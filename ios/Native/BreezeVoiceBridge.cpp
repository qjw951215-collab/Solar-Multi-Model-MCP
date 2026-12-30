#include "BreezeVoiceBridge.h"
#if __has_include(<onnxruntime/onnxruntime_cxx_api.h>)
#include <onnxruntime/onnxruntime_cxx_api.h>
#elif __has_include(<onnxruntime_cxx_api.h>)
#include <onnxruntime_cxx_api.h>
#else
#include "include/onnxruntime_cxx_api.h"
#endif
#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <limits>
#include <numeric>
#include <random>
#include <sstream>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>
#if defined(SOLAR_VOICE_PROFILE)
#include <chrono>
#include <os/log.h>
#endif

namespace {
#if defined(SOLAR_VOICE_PROFILE)
struct ProfileSpan {
    const char* name;
    std::chrono::steady_clock::time_point start=std::chrono::steady_clock::now();
    explicit ProfileSpan(const char* stage):name(stage){}
    ~ProfileSpan(){
        static os_log_t log=os_log_create("org.solar.dialogue.performance","tts");
        const double elapsed=std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-start).count();
        os_log_with_type(log,OS_LOG_TYPE_DEFAULT,"stage=%{public}s ms=%{public}.1f",name,elapsed);
    }
};
#else
struct ProfileSpan{explicit ProfileSpan(const char*){}};
#endif
constexpr int64_t D=1024, MEL=80, SR=22050, EOS=4096, LAYERS=14;
constexpr int32_t kUnsupported=1,kCancelled=2,kData=3,kRuntime=4;
constexpr size_t kMaxInputBytes=1024, kMaxTargetTokens=96, kMaxSpeechTokens=1200;
struct Failure {int32_t code;};
[[noreturn]] void fail(int32_t code) {throw Failure{code};}
struct Cancel {
    SolarBreezeCancellation callback; void* context;
    void check() const { if(callback && callback(context)) fail(kCancelled); }
};
std::string file(const std::string& path,size_t max) {
    std::ifstream stream(path,std::ios::binary|std::ios::ate);
    if(!stream) fail(kData);
    const auto n=stream.tellg();
    if(n<0 || static_cast<uint64_t>(n)>max) fail(kData);
    std::string s(static_cast<size_t>(n),'\0');stream.seekg(0);
    if(!s.empty()&&!stream.read(s.data(),n)) fail(kData);
    return s;
}
template<class T> std::vector<T> bin(const std::string& path,size_t count) {
    auto s=file(path,count*sizeof(T));
    if(s.size()!=count*sizeof(T)) fail(kData);
    std::vector<T> v(count); std::memcpy(v.data(),s.data(),s.size());return v;
}
std::vector<double> nums(const std::string& s,const char* name,size_t maxCount) {
    const std::string key=std::string("\"")+name+"\"";
    auto i=s.find(key); if(i==std::string::npos) fail(kData);
    i=s.find(':',i+key.size()); if(i==std::string::npos) fail(kData);
    ++i;while(i<s.size()&&isspace(static_cast<unsigned char>(s[i])))++i;
    bool array=i<s.size()&&s[i]=='[';if(array)++i;
    std::vector<double> v;
    while(i<s.size()) {
        while(i<s.size()&&(isspace(static_cast<unsigned char>(s[i]))||s[i]==','))++i;
        if(array&&i<s.size()&&s[i]==']')return v;
        if(i>=s.size()||v.size()>=maxCount)fail(kData);
        char* end=nullptr; const char* begin=s.c_str()+i;double d=std::strtod(begin,&end);
        if(begin==end||!std::isfinite(d))fail(kData);
        v.push_back(d);i=static_cast<size_t>(end-s.c_str());
        if(!array)return v;
    }
    fail(kData);
}
std::vector<int64_t> integs(const std::string&s,const char*n,size_t max,int64_t bound) {
    std::vector<int64_t> v;for(double d:nums(s,n,max)) {
        if(d<0||d>bound||std::floor(d)!=d)fail(kData);v.push_back(static_cast<int64_t>(d));
    }return v;
}
std::vector<float> floats(const std::string&s,const char*n,size_t count) {
    auto x=nums(s,n,count);if(x.size()!=count)fail(kData);
    std::vector<float> v;for(double d:x){if(std::abs(d)>1e6)fail(kData);v.push_back(static_cast<float>(d));}
    return v;
}
std::string unb64(const std::string& s) {
    static const std::string abc="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;unsigned n=0;int bits=0;
    for(unsigned char c:s){if(c=='=')break;auto i=abc.find(c);if(i==std::string::npos)fail(kData);n=(n<<6)|static_cast<unsigned>(i);bits+=6;if(bits>=8){bits-=8;out.push_back(static_cast<char>((n>>bits)&255));}}
    return out;
}
struct Rune {uint32_t scalar;std::string bytes;};
std::vector<Rune> runes(const std::string&s) {
    std::vector<Rune> out;
    for(size_t i=0;i<s.size();) {
        unsigned char a=s[i];size_t n=a<0x80?1:(a>=0xc2&&a<=0xdf)?2:(a>=0xe0&&a<=0xef)?3:(a>=0xf0&&a<=0xf4)?4:0;
        if(!n||i+n>s.size())fail(kUnsupported);
        uint32_t c=a&(n==1?0x7f:(1<<(7-n))-1);
        for(size_t k=1;k<n;++k){unsigned char b=s[i+k];if((b&0xc0)!=0x80)fail(kUnsupported);c=(c<<6)|(b&0x3f);}
        if((n==2&&c<0x80)||(n==3&&c<0x800)||(n==4&&c<0x10000)||c>0x10ffff||(c>=0xd800&&c<=0xdfff))fail(kUnsupported);
        out.push_back({c,s.substr(i,n)});i+=n;
    }
    return out;
}
enum class Kind {Letter, Number, Punct, Space};
Kind kind(uint32_t c) {
    if(c==0x20||c==9||c==10||c==13||c==0x3000)return Kind::Space;
    if((c>=0x3400&&c<=0x9fff)||(c>=0x20000&&c<=0x2fa1f)||(c>=0xf900&&c<=0xfaff)||(c>='A'&&c<='Z')||(c>='a'&&c<='z')||(c>=0xff21&&c<=0xff3a)||(c>=0xff41&&c<=0xff5a))return Kind::Letter;
    if((c>='0'&&c<='9')||(c>=0xff10&&c<=0xff19))return Kind::Number;
    if((c>=0x21&&c<=0x7e)||(c>=0x2000&&c<=0x206f)||(c>=0x3001&&c<=0x303f)||(c>=0xff01&&c<=0xff60)||c==0x00b7)return Kind::Punct;
    fail(kUnsupported);
}
class Tokenizer {
    std::unordered_map<std::string,int64_t> ranks;
    void piece(std::string p,std::vector<int64_t>&out) const {
        auto whole=ranks.find(p); if(whole!=ranks.end()){out.push_back(whole->second);return;}
        std::vector<std::string> parts;for(char c:p) parts.emplace_back(1,c);
        while(parts.size()>1) {
            int64_t best=INT64_MAX;size_t index=parts.size();
            for(size_t i=0;i+1<parts.size();++i){
                auto r=ranks.find(parts[i]+parts[i+1]);if(r!=ranks.end()&&r->second<best){best=r->second;index=i;}
            }
            if(index==parts.size())break;
            parts[index]+=parts[index+1];parts.erase(parts.begin()+static_cast<ptrdiff_t>(index+1));
        }
        for(auto&p:parts){auto r=ranks.find(p);if(r==ranks.end())fail(kData);out.push_back(r->second);}
    }
public:
    explicit Tokenizer(const std::string&path) {
        std::istringstream s(file(path,2000000));std::string b64;int64_t rank;
        while(s>>b64>>rank){if(rank<0||rank>50256)fail(kData);ranks.emplace(unb64(b64),rank);}
        if(ranks.size()<50000)fail(kData);
    }
    std::vector<int64_t> encode(const std::string&s)const {
        auto r=runes(s);std::vector<int64_t> out;
        size_t i=0;while(i<r.size()){
            std::string p;
            if(r[i].scalar=='\''&&i+1<r.size()){
                bool found=false;
                for(const std::string ending:{"re","ve","ll","s","t","m","d"}){
                    if(i+1+ending.size()>r.size())continue;bool match=true;
                    for(size_t k=0;k<ending.size();++k) if(r[i+1+k].scalar!=static_cast<unsigned char>(ending[k]))match=false;
                    if(match){piece("'"+ending,out);i+=1+ending.size();found=true;break;}
                }
                if(found)continue;
            }
            if(r[i].scalar==32&&i+1<r.size()&&kind(r[i+1].scalar)!=Kind::Space){p=r[i++].bytes;}
            Kind k=kind(r[i].scalar);
            size_t j=i;
            while(j<r.size()&&kind(r[j].scalar)==k)++j;
            if(k==Kind::Space&&j<r.size()&&j>i+1&&r[j-1].scalar==32)--j;
            while(i<j)p+=r[i++].bytes;
            if(p.empty()) fail(kUnsupported);
            piece(std::move(p),out);
            if(out.size()>kMaxTargetTokens)fail(kUnsupported);
        }
        if(out.empty())fail(kUnsupported);return out;
    }
};
Ort::Env privateEnv(){
    // Microsoft ORT 1DS may initialize before DisableTelemetryEvents can act.
    // Set the official full opt-out before creating any OrtEnv, also set by app init.
#if defined(_WIN32)
    if(_putenv_s("ORT_DISABLE_TELEMETRY","1")!=0)fail(kRuntime);
#else
    if(setenv("ORT_DISABLE_TELEMETRY","1",1)!=0)fail(kRuntime);
#endif
    Ort::Env env(ORT_LOGGING_LEVEL_ERROR,"SolarOfflineVoice");
    env.DisableTelemetryEvents();
    return env;
}
struct Runtime {
    Ort::Env env=privateEnv();
    Ort::SessionOptions options;
    Ort::MemoryInfo mem=Ort::MemoryInfo::CreateCpu(OrtArenaAllocator,OrtMemTypeDefault);
    const int32_t cpuThreads;
    explicit Runtime(int32_t threads):cpuThreads(std::clamp<int32_t>(threads,2,4)){
        options.SetIntraOpNumThreads(cpuThreads);
        options.SetInterOpNumThreads(1);
        options.SetExecutionMode(ORT_SEQUENTIAL);
        options.SetGraphOptimizationLevel(ORT_ENABLE_ALL);
        options.DisableMemPattern();
        options.DisableCpuMemArena();
    }
    Ort::Session load(const std::string&p,bool fixedFlowShapes=false,bool shortLLMArena=false){
        const auto separator=p.find_last_of('/');
        ProfileSpan loadTimer(p.c_str()+(separator==std::string::npos?0:separator+1));
        // Only the repeated flow pass has identical tensor shapes. Arena/pattern
        // allocations are local to this session and released between clauses;
        // never retain all five inference sessions on mobile.
        if(fixedFlowShapes||shortLLMArena){
            auto fixed=options.Clone();fixed.EnableCpuMemArena();
            if(fixedFlowShapes)fixed.EnableMemPattern();
            // The autoregressive KV shapes vary each token, so never enable
            // memory-pattern caching for the LLM. Arena use is bounded by
            // the short-reply policy below; conservative devices keep it off.
            // Host A/B on the exact pinned graphs (3 CPUs, ORT 1.32)
            // measured lower flow and LLM execution time with ALL + dynamic
            // block base 4, with zero flow/logits/sampled-KV difference.
            // Keep the original ALL graph/precision/steps, and the existing
            // bounded arena policy. Long or constrained shapes stay unchanged.
            if(cpuThreads>=3){
                try{
                    auto scheduled=fixed.Clone();
                    scheduled.AddConfigEntry("session.dynamic_block_base","4");
                    Ort::Session session(env,p.c_str(),scheduled);
#if defined(SOLAR_VOICE_PROFILE)
                    static os_log_t log=os_log_create("org.solar.dialogue.performance","tts");
                    os_log_with_type(log,OS_LOG_TYPE_DEFAULT,"stage=cpu_schedule blocks=4 threads=%{public}d",cpuThreads);
#endif
                    return session;
                }catch(const Ort::Exception&){
                    // A platform-specific scheduler option must never make
                    // a valid local graph unusable. Fall back before Run;
                    // do not repeat inference or change the random state.
#if defined(SOLAR_VOICE_PROFILE)
                    static os_log_t log=os_log_create("org.solar.dialogue.performance","tts");
                    os_log_with_type(log,OS_LOG_TYPE_DEFAULT,"stage=cpu_schedule_fallback blocks=0");
#endif
                }
            }
            return Ort::Session(env,p.c_str(),fixed);
        }
        return Ort::Session(env,p.c_str(),options);
    }
    template<class T> Ort::Value tensor(std::vector<T>& d,std::initializer_list<int64_t> shape){
        return Ort::Value::CreateTensor<T>(mem,d.data(),d.size(),shape.begin(),shape.size());
    }
    template<class T>std::vector<T> result(Ort::Value& v,size_t expected) {
        auto info=v.GetTensorTypeAndShapeInfo();
        if(info.GetElementCount()!=expected)fail(kRuntime);
        const T* a=v.GetTensorData<T>();return {a,a+expected};
    }
    std::vector<Ort::Value> run(Ort::Session& s,const std::vector<const char*>& names,std::vector<Ort::Value>& input,const std::vector<const char*>& outputs){
        return s.Run(Ort::RunOptions{nullptr},names.data(),input.data(),input.size(),outputs.data(),outputs.size());
    }
};
using Half=Ort::Float16_t;
template<class T>void append(std::vector<T>&o,const std::vector<T>&x){o.insert(o.end(),x.begin(),x.end());}
void addHalf(std::vector<Half>&o,const float* p,size_t n){for(size_t i=0;i<n;++i)o.emplace_back(p[i]);}
void finite(const std::vector<float>&s){for(float v:s)if(!std::isfinite(v))fail(kRuntime);}
struct Clause {
    std::vector<int64_t> target,speech;
    std::vector<float> textEmb,mu,spks,cond,mask,x;
    int64_t F=0,T=0;
    // A separate generator and distribution per clause; no shared autoregressive
    // cache, sampling state or acoustic tensors. Gaussian distribution state
    // persists across the flow/vocoder phases exactly as in the single path.
    std::mt19937 gen{std::random_device{}()};
    std::normal_distribution<float> gaussian{0,1};
};
std::vector<std::vector<float>> synthMany(const std::string&dir,const std::vector<std::string>&texts,Cancel cancel,int32_t threads,int32_t flowSteps){
    if(texts.empty()||texts.size()>2)fail(kUnsupported);
    ProfileSpan total("native_total");
    auto path=[&](const char*f){return dir+"/"+f;};
    cancel.check();
    Tokenizer tokenizer(path("tokenizer/multilingual.tiktoken"));
    std::vector<Clause> clauses;
    clauses.reserve(texts.size());
    for(const auto& text:texts){cancel.check();clauses.emplace_back();clauses.back().target=tokenizer.encode(text);}
    std::string voice=file(path("voices/female_zh.json"),262144);
    auto prompt=integs(voice,"prompt_speech_token",2000,EOS-1);
    auto ptext=integs(voice,"prompt_text",2000,60000);
    auto spk=floats(voice,"llm_spk",D);
    auto voiceEmb=floats(voice,"embedding",192);
    auto frames=integs(voice,"prompt_frames",1,2000);
    if(prompt.empty()||ptext.empty()||frames.size()!=1||frames[0]==0)fail(kData);
    const int64_t P=frames[0];
    auto feat=bin<Half>(path("voices/female_zh.feat.f16"),MEL*P);
    auto sos=bin<float>(path("sos_task.f32"),2*D);
    auto emb=bin<Half>(path("speech_embedding.f16"),EOS*D);
    Runtime rt(threads);
    {
        ProfileSpan phaseTimer("text_encoder_total");cancel.check();auto model=rt.load(path("text_encoder.onnx"));
        for(auto& clause:clauses){
            cancel.check();auto& target=clause.target;auto& textEmb=clause.textEmb;
        auto tokens=ptext;append(tokens,target);
        std::vector<Ort::Value> in;in.emplace_back(rt.tensor(tokens,{1,static_cast<int64_t>(tokens.size())}));
        auto out=rt.run(model,{"text"},in,{"text_emb"});
        textEmb=rt.result<float>(out[0],tokens.size()*D);finite(textEmb);
        }
    }
    {
        ProfileSpan phaseTimer("llm_total");cancel.check();
        bool shortLLMArena=threads>=3;
        for(const auto& clause:clauses){
            const size_t estimatedKV=prompt.size()+ptext.size()+clause.target.size()+4+std::min(kMaxSpeechTokens,clause.target.size()*30);
            shortLLMArena=shortLLMArena && estimatedKV<=900;
        }
        auto llm=rt.load(path("llm_step.onnx"),false,shortLLMArena);
        for(auto& clause:clauses){
            cancel.check();auto& target=clause.target;auto& textEmb=clause.textEmb;auto& speech=clause.speech;auto& gen=clause.gen;
        std::vector<std::string> nameStorage,outputStorage;
        nameStorage.reserve(1+LAYERS*2);outputStorage.reserve(1+LAYERS*2);
        nameStorage.push_back("xs");outputStorage.push_back("logp");
        for(int i=0;i<LAYERS;++i)for(auto v:{"key","value"}){
            nameStorage.push_back(std::string("past_")+v+"_"+std::to_string(i));
            outputStorage.push_back(std::string("present_")+v+"_"+std::to_string(i));
        }
        std::vector<const char*> inputs,outputs;
        for(auto& n:nameStorage)inputs.push_back(n.c_str());for(auto& n:outputStorage)outputs.push_back(n.c_str());
        std::vector<Half> prefix;
        addHalf(prefix,sos.data(),D);addHalf(prefix,spk.data(),D);addHalf(prefix,textEmb.data(),textEmb.size());
        addHalf(prefix,sos.data()+D,D);
        for(auto t:prompt)prefix.insert(prefix.end(),emb.begin()+t*D,emb.begin()+(t+1)*D);
        std::vector<Ort::Value> past;past.reserve(LAYERS*2);
        Half empty;
        const int64_t emptyShape[4]={1,16,0,64};
        for(int i=0;i<LAYERS*2;++i)past.emplace_back(Ort::Value::CreateTensor<Half>(rt.mem,&empty,0,emptyShape,4));
        // KV tensors grow each token. Keep their ownership isolated, but
        // reuse the C++ wrapper vector and float logits scratch.
        std::vector<Ort::Value> feed;feed.reserve(1+LAYERS*2);
        std::vector<float> logp(EOS+1);
        auto run=[&](std::vector<Half>&x){
            cancel.check();feed.clear();
            feed.emplace_back(rt.tensor(x,{1,static_cast<int64_t>(x.size()/D),D}));
            for(auto& p:past)feed.emplace_back(std::move(p));
            auto r=rt.run(llm,inputs,feed,outputs);
            past.clear();for(size_t i=1;i<r.size();++i)past.emplace_back(std::move(r[i]));
            auto count=r[0].GetTensorTypeAndShapeInfo().GetElementCount();
            if(count!=EOS+1)fail(kRuntime);
            const auto* h=r[0].GetTensorData<Half>();for(size_t i=0;i<count;++i)logp[i]=h[i].ToFloat();
            // Release moved-in KV states immediately after Run.
            feed.clear();
        };
        run(prefix);
        size_t maxTokens=std::min(kMaxSpeechTokens,target.size()*30);
        bool ended=false;
        // Reuse small sampling and token buffers instead of allocating them
        // on every autoregressive step. The sampling probabilities are unchanged.
        std::vector<size_t> ids;ids.reserve(EOS+1);
        std::vector<double> weights;weights.reserve(25);
        std::vector<Half> row(D);
        for(size_t step=0;step<maxTokens;++step){
            cancel.check();ids.clear();
            for(size_t i=0;i<logp.size();++i){if(std::isnan(logp[i])||logp[i]==std::numeric_limits<float>::infinity())fail(kRuntime);if(std::isfinite(logp[i])&&(i!=EOS||step>=target.size()*3))ids.push_back(i);}
            if(ids.empty())fail(kRuntime);
            size_t k=std::min<size_t>(25,ids.size());
            std::partial_sort(ids.begin(),ids.begin()+k,ids.end(),[&](auto a,auto b){return logp[a]>logp[b];});
            ids.resize(k);weights.clear();for(auto id:ids)weights.push_back(std::exp(logp[id]-logp[ids[0]]));
            std::discrete_distribution<size_t> choose(weights.begin(),weights.end());
            int64_t token=static_cast<int64_t>(ids[choose(gen)]);
            if(token==EOS){ended=true;break;}
            speech.push_back(token);std::copy_n(emb.begin()+token*D,D,row.begin());
            run(row);
        }
        if(!ended||speech.empty())fail(kRuntime);
#if defined(SOLAR_VOICE_PROFILE)
        {
            static os_log_t log=os_log_create("org.solar.dialogue.performance","tts");
            os_log_with_type(log,OS_LOG_TYPE_DEFAULT,"stage=llm_counts target_count=%{public}zu speech_count=%{public}zu threads=%{public}d",
                target.size(),speech.size(),threads);
        }
#endif
            textEmb.clear();textEmb.shrink_to_fit();
        }
    }
    emb.clear();emb.shrink_to_fit();
    {
        ProfileSpan phaseTimer("flow_encoder_total");cancel.check();auto model=rt.load(path("flow_encoder.onnx"));
        for(auto& clause:clauses){
            cancel.check();auto& speech=clause.speech;auto& T=clause.T;auto& F=clause.F;
            F=static_cast<int64_t>(speech.size())*SR/(50*256); T=P+F;
            if(F<=0||T>4096)fail(kRuntime);
            auto& mu=clause.mu;auto& spks=clause.spks;auto& cond=clause.cond;auto& mask=clause.mask;
            mu.resize(2*MEL*T);spks.resize(2*MEL);cond.resize(2*MEL*T);mask.resize(2*T,1);
        auto all=prompt;append(all,speech);std::vector<float> frame(static_cast<size_t>(T));
        std::vector<Ort::Value>in;
        in.emplace_back(rt.tensor(all,{1,static_cast<int64_t>(all.size())}));in.emplace_back(rt.tensor(voiceEmb,{1,192}));in.emplace_back(rt.tensor(frame,{T}));
        auto out=rt.run(model,{"token","embedding","frame_ref"},in,{"mu","spks"});
        auto m=rt.result<float>(out[0],MEL*T);auto s=rt.result<float>(out[1],MEL);
        finite(m);finite(s);std::copy(m.begin(),m.end(),mu.begin());std::copy(s.begin(),s.end(),spks.begin());
            for(int64_t c=0;c<MEL;++c)for(int64_t p=0;p<P;++p)cond[c*T+p]=feat[c*P+p].ToFloat();
            finite(cond);
        }
    }
    {
        ProfileSpan phaseTimer("flow_estimator_total");cancel.check();
        // Fixed-shape pattern caching is safe when every sequential clause has
        // the same bounded shape. Differing shapes use the conservative path.
        const bool fixed=clauses.front().T<=1200 && std::all_of(clauses.begin(),clauses.end(),[&](const Clause& c){return c.T==clauses.front().T;});
        auto model=rt.load(path("flow_estimator.onnx"),fixed);
        for(auto& clause:clauses){
            cancel.check();const int64_t T=clause.T;
            auto& mu=clause.mu;auto& spks=clause.spks;auto& cond=clause.cond;auto& mask=clause.mask;
            auto& gen=clause.gen;auto& gaussian=clause.gaussian;auto& x=clause.x;
            x.resize(MEL*T);std::vector<float> xx(2*MEL*T);
            for(auto&v:x)v=gaussian(gen);
        const int steps=flowSteps == 5 ? 5 : 10;constexpr float pi=3.1415926535897932f;
#if defined(SOLAR_VOICE_PROFILE)
        {
            static os_log_t log=os_log_create("org.solar.dialogue.performance","tts");
            os_log_with_type(log,OS_LOG_TYPE_DEFAULT,"stage=flow_counts frames=%{public}lld steps=%{public}d threads=%{public}d",
                static_cast<long long>(T),steps,threads);
        }
#endif
        // The pinned flow graph's six input shapes and dphi output
        // [2,80,T] are identical for every integration step. Keep buffer
        // addresses stable, update only x/t, and preallocate the output.
        // This does not change any arithmetic, random draw, weights or steps.
        std::vector<float> tv(2),dphi(xx.size());
        std::vector<Ort::Value> in;in.reserve(6);
        in.emplace_back(rt.tensor(xx,{2,MEL,T}));in.emplace_back(rt.tensor(mask,{2,1,T}));in.emplace_back(rt.tensor(mu,{2,MEL,T}));
        in.emplace_back(rt.tensor(tv,{2}));in.emplace_back(rt.tensor(spks,{2,MEL}));in.emplace_back(rt.tensor(cond,{2,MEL,T}));
        auto out=rt.tensor(dphi,{2,MEL,T});
        constexpr std::array<const char*,6> inNames={"x","mask","mu","t","spks","cond"};
        constexpr std::array<const char*,1> outNames={"dphi"};
        for(int i=0;i<steps;++i){
            cancel.check();float t=1-std::cos((static_cast<float>(i)/steps)*(pi/2));
            float dt=1-std::cos((static_cast<float>(i+1)/steps)*(pi/2))-t;
            std::copy(x.begin(),x.end(),xx.begin());std::copy(x.begin(),x.end(),xx.begin()+x.size());
            tv[0]=t;tv[1]=t;
            {
                ProfileSpan runTimer(i==0?"flow_estimator_first_run":"flow_estimator_step");
                model.Run(Ort::RunOptions{nullptr},inNames.data(),in.data(),in.size(),outNames.data(),&out,1);
            }
            if(out.GetTensorTypeAndShapeInfo().GetElementCount()!=dphi.size())fail(kRuntime);
            const auto* d=out.GetTensorData<float>();
            if(d!=dphi.data())fail(kRuntime); // a CPU prebound output must preserve storage
            for(size_t j=0;j<x.size();++j)x[j]+=dt*(1.7f*d[j]-.7f*d[x.size()+j]);
            finite(x);
        }
            // Release acoustics that the vocoder does not need before the
            // next clause. Only one graph/session is resident at any time.
            for(auto* v:{&mu,&spks,&cond,&mask}){v->clear();v->shrink_to_fit();}
        }
    }
    std::vector<std::vector<float>> waves;waves.reserve(clauses.size());
    {
        ProfileSpan phaseTimer("vocoder_total");cancel.check();auto model=rt.load(path("hift.onnx"));
        for(auto& clause:clauses){
            cancel.check();const int64_t F=clause.F,T=clause.T;
            auto& x=clause.x;auto& gen=clause.gen;auto& gaussian=clause.gaussian;
    std::vector<float> mel(MEL*F),phase(9),noise(256*F);
    for(int64_t c=0;c<MEL;++c)std::copy(x.begin()+c*T+P,x.begin()+(c+1)*T,mel.begin()+c*F);
    std::uniform_real_distribution<float> uniform(-3.14159265f,3.14159265f);
    for(auto&v:phase)v=uniform(gen);for(auto&v:noise)v=gaussian(gen);
    cancel.check();
    std::vector<Ort::Value>in;
    in.emplace_back(rt.tensor(mel,{1,MEL,F}));in.emplace_back(rt.tensor(phase,{1,9,1}));in.emplace_back(rt.tensor(noise,{1,1,256*F}));
    auto out=rt.run(model,{"mel","phase","noise"},in,{"wav"});
    size_t n=out[0].GetTensorTypeAndShapeInfo().GetElementCount();
    if(n<SR/4||n>SR*25)fail(kRuntime);
    auto wav=rt.result<float>(out[0],n);finite(wav);
    float peak=0;for(auto& v:wav){peak=std::max(peak,std::abs(v));v=std::clamp(v,-1.f,1.f);}
    if(peak<.001f)fail(kRuntime);

            cancel.check();waves.emplace_back(std::move(wav));
            x.clear();x.shrink_to_fit();
        }
    }
    cancel.check();return waves;
}
std::vector<float> synth(const std::string&dir,const std::string&text,Cancel cancel,int32_t threads,int32_t flowSteps){
    auto waves=synthMany(dir,{text},cancel,threads,flowSteps);
    return std::move(waves.front());
}
}
extern "C" int32_t solar_breeze_synthesize_with_options(const char* d,const char* t,int32_t threads,int32_t flowSteps,SolarBreezeCancellation callback,void* context,SolarBreezeAudio*out){
    if(!out)return kData;*out={nullptr,0,0};
    if(!d||!t)return kData;
    try {
        Cancel cancel{callback,context};cancel.check();size_t len=strnlen(t,kMaxInputBytes+1);
        if(len==0||len>kMaxInputBytes)return kUnsupported;
        auto wav=synth(d,std::string(t,len),cancel,threads,flowSteps);
        cancel.check();auto* p=static_cast<float*>(std::malloc(wav.size()*sizeof(float)));if(!p)return kRuntime;
        std::copy(wav.begin(),wav.end(),p);*out={p,wav.size(),SR};return 0;
    }catch(const Failure& f){return f.code;}catch(...){return kRuntime;}
}
extern "C" int32_t solar_breeze_synthesize_group(const char* d,const char* first,const char* second,int32_t threads,int32_t flowSteps,SolarBreezeCancellation callback,void* context,SolarBreezeAudio* firstOut,SolarBreezeAudio* secondOut){
    if(!firstOut||!secondOut||firstOut==secondOut)return kData;
    *firstOut={nullptr,0,0};*secondOut={nullptr,0,0};
    if(!d||!first||!second)return kData;
    try{
        Cancel cancel{callback,context};cancel.check();
        std::vector<std::string> texts;
        for(const char* t:{first,second}){
            const size_t len=strnlen(t,kMaxInputBytes+1);
            if(!len||len>kMaxInputBytes)return kUnsupported;
            texts.emplace_back(t,len);
        }
        auto waves=synthMany(d,texts,cancel,threads,flowSteps);
        cancel.check();
        auto* a=static_cast<float*>(std::malloc(waves[0].size()*sizeof(float)));
        auto* b=static_cast<float*>(std::malloc(waves[1].size()*sizeof(float)));
        if(!a||!b){std::free(a);std::free(b);return kRuntime;}
        std::copy(waves[0].begin(),waves[0].end(),a);
        std::copy(waves[1].begin(),waves[1].end(),b);
        if(callback&&callback(context)){std::free(a);std::free(b);return kCancelled;}
        *firstOut={a,waves[0].size(),SR};*secondOut={b,waves[1].size(),SR};return 0;
    }catch(const Failure& f){return f.code;}catch(...){return kRuntime;}
}
extern "C" int32_t solar_breeze_synthesize_with_threads(const char*d,const char*t,int32_t threads,SolarBreezeCancellation callback,void*context,SolarBreezeAudio*out){
    return solar_breeze_synthesize_with_options(d,t,threads,10,callback,context,out);
}
extern "C" int32_t solar_breeze_synthesize(const char*d,const char*t,SolarBreezeCancellation callback,void*context,SolarBreezeAudio*out){
    return solar_breeze_synthesize_with_options(d,t,2,10,callback,context,out);
}
extern "C" void solar_breeze_free(float* samples){std::free(samples);}
