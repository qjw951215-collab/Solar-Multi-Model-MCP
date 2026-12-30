import Foundation

enum VoicePackCatalog{
 static let taiwan=VoicePackManifest(pack:.taiwan,repository:"gnehs/BreezyVoice-ONNX",revision:"ad76c6f99b9fe151545c37305082aa8aa1e40dea",files:[
 .init("text_encoder.onnx",62117414,"bd80ef2a03df578642652030218193eb77a5fc020675a29e25cb499cb85dab69"),
 .init("llm_step.onnx",147773898,"e961ff966e8c1e9ef59e283fac9ed0814d18cca99a475564e30a106d1e9e9fc7"),
 .init("flow_encoder.onnx",56417148,"3dfe7b51272e257a6c2bd88c9c6320f0163e8713197d9a636e10bbe7bc2acb53"),
 .init("flow_estimator.onnx",165054327,"b877b8e69376b6fc1b1522c839bb1482d184a14c0db54a586d6fdd7d6fa6bc4b"),
 .init("hift.onnx",81911717,"590b16b02c91ac4b1d598af136fb2c542ce313acbca2d2fb92524f118107ce42"),
 .init("speech_embedding.f16",8388608,"144a0e103f9bed3c516777bd9e440342b31f20e74c22a054a6cea4038e72a348"),
 .init("sos_task.f32",8192,"22026cb2eea2c4ae1124f525f1155f297fdb5b077190b3c1cec408c232071780"),
 .init("voices/female_zh.json",27628,"1b0b12ab0f12cb294dc9fae2506a5d8b10edd820aa08ce319f7592de36cf1045"),
 .init("voices/female_zh.feat.f16",57280,"2e451225a82ea49eb909e1edd078c8db1d0dc1b8327c442ee7aee923ee7663cc"),
 .init("tokenizer/multilingual.tiktoken",816730,"b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126")
 ])
 static let mandarin=VoicePackManifest(pack:.mandarin,repository:"csukuangfj/kokoro-multi-lang-v1_1",revision:"ab6064781289267ddf04cba00aeb701911449da0",files:[
 .init("LICENSE",11358,"cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30"),
 .init("date-zh.fst",59154,"eb8aa079ae3cb81d8f4404992f39d61a0cb990947512b5b8d1e54d1f6980e718"),
 .init("lexicon-us-en.txt",5956885,"7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14"),
 .init("lexicon-zh.txt",2122145,"b8a5355d282c26b2e6b739c79dcf9a899f92abd7af3361f4039684b384da9486"),
 .init("model.onnx",325561476,"99db0bc8fd0c5033d249fe922db16768b71b4a6b26cfd93d206fbf66c76efb5f"),
 .init("number-zh.fst",64482,"743f402181fcfebf76cc2f0546b71fa26476e626fbe4e460fb7b4c3a7a8bd5bd"),
 .init("phone-zh.fst",88630,"1ac2b6fa56b1442320c4de7db08353bab8963a2b57f365eebcdd3a2d3562f8d7"),
 .init("tokens.txt",1111,"931ab2df2400cd65d580a22402024c2347ced8ae9ea300e545144b1aacc48e14"),
 .init("voices.bin",53790720,"e64a5a581d8c2a350d848f51c3121657cd83aa07ed6109172177345874a7244c")
 ])
}
