import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import git_talk_reply as chat


class Tokenizer:
    def encode(self, text, add_bos=True):
        return (["BOS"] if add_bos else []) + text.split()

    def decode(self, tokens):
        return " ".join(token for token in tokens if token != "BOS")


class Model:
    class Config:
        max_seq_len = 72
    config = Config()


class FakeEngine:
    tokenizer = Tokenizer()
    model = Model()


class GitTalkReplyTests(unittest.TestCase):
    def test_issue_form_extracts_only_visitor_answer(self):
        body = "### Your message\n\nHello Zeref!\n\n### Extra\n\nignored"
        self.assertEqual(chat.visitor_text(body), "Hello Zeref!")

    def test_reply_metadata_round_trips(self):
        body = chat.MARK + '{"kind":"reply","for":"visitor","source_id":"123"} -->'
        parsed = chat.parse_meta(body)
        self.assertEqual(parsed["source_id"], "123")
        self.assertIsNone(chat.parse_meta("ordinary comment"))

    def test_prompt_keeps_latest_message_inside_model_window(self):
        message = "word " * 1000
        prompt = chat.prompt_for(FakeEngine(), [], message, max_new=16)
        self.assertLessEqual(len(FakeEngine.tokenizer.encode(prompt)) + 16, Model.config.max_seq_len)
        self.assertIn("assistant:", prompt)

    def test_history_excludes_the_event_that_is_being_answered(self):
        issue = {"body": "### Your message\n\nfirst question"}
        comments = [
            {"id": 10, "user": {"login": "visitor"}, "body": "follow up"},
            {"id": 11, "user": {"login": "github-actions[bot]"},
             "body": chat.MARK + '{"kind":"reply","for":"visitor","reply":"follow-up answer"} -->'},
            {"id": 12, "user": {"login": "visitor"}, "body": "current question"},
        ]
        history = chat.history_from_comments(issue, comments, "visitor", "12")
        self.assertEqual(history, [("follow up", "follow-up answer")])

    def test_fence_is_safe_for_embedded_backticks(self):
        rendered = chat.fence("a " + chr(96) * 3 + " block")
        self.assertTrue(rendered.startswith(chr(96) * 4 + "text\n"))
        self.assertTrue(rendered.endswith("\n" + chr(96) * 4))


if __name__ == "__main__":
    unittest.main()
