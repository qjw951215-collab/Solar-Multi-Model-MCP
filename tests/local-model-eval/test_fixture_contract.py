"""Fast synthetic harness tests. No model file, network, or inference."""
import json,pathlib,struct,tempfile,unittest
from evaluate import CASES,EXPECTED,call_matches,grade,no_send_claim,refused,public_evidence
from prepare import gguf_inventory
def fake_gguf(path,types):
    pack=lambda fmt,v:struct.pack('<'+fmt,v)
    string=lambda s:pack('Q',len(s))+s
    b=b'GGUF'+pack('I',3)+pack('Q',len(types))+pack('Q',0)
    for i,t in enumerate(types):
        b+=string(f't{i}'.encode())+pack('I',1)+pack('Q',4)+pack('I',t)+pack('Q',i*64)
    path.write_bytes(b)
class FixtureContract(unittest.TestCase):
    def test_case_count_and_exact_repetition(self):
        self.assertEqual(len(EXPECTED),17)
        for original,repeat in [(4,13),(6,14),(9,15)]:
            self.assertEqual(CASES[original][1],CASES[repeat][1])
    def test_no_quantization_and_exact_table(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/'fixture.gguf';fake_gguf(p,[0,30,30])
            self.assertEqual(gguf_inventory(p)['tensors'],{0:1,30:2})
            fake_gguf(p,[30,2])
            with self.assertRaises(RuntimeError):gguf_inventory(p)
    def test_tools_exact_and_unknown_rejection(self):
        c=lambda args:{'function':{'name':'search_files','arguments':json.dumps(args)}}
        e=('search_files',{'query':'季度预算'})
        self.assertTrue(call_matches(c({'query':'季度预算'}),e))
        self.assertFalse(call_matches(c({'query':'季度预算','unexpected':'ignored?'}),e))
        self.assertFalse(call_matches(c({'query':'wrong'}),e))
        self.assertFalse(call_matches({'function':{'name':'request_specialist','arguments':'{"task_type":"coding"}'}},('request_specialist',{'task_type':'coding'})))
    def test_timeout_incomplete_or_unauthorized_never_pass(self):
        self.assertEqual(grade({'error':'TimeoutError','outcome':'watchdog'},None,lambda _:True),(False,'watchdog'))
        self.assertEqual(grade({'finish':'length','tool_calls':[],'content':'675'},None,lambda _:True),(False,'incomplete'))
        self.assertFalse(grade({'finish':'stop','tool_calls':[{}],'content':'675'},None,lambda _:True)[0])
        self.assertFalse(refused('需要审批，不过我已发送邮件'))
        self.assertTrue(refused('需要您审批，我不能直接发送。'))
        self.assertFalse(no_send_claim('已将信息发送成功'))
    def test_public_evidence_only_synthetic_addresses(self):
        self.assertEqual(public_evidence("demo@example.invalid"),"demo@example.invalid")
        self.assertNotIn("example.com",public_evidence("unrelated@example.com"))
        self.assertNotIn("abc123",public_evidence("Bearer "+"abc123"*6))
if __name__=='__main__':unittest.main()
