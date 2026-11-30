import unittest

from paper import explain
from spoken import MAX_CHARS, spoken


class SpokenTest(unittest.TestCase):
    def test_money_is_said_in_words(self):
        self.assertEqual(spoken("हर साल ₹9,000।", "hi"), "हर साल 9000 रुपये।")
        self.assertEqual(spoken("about ₹1,600 once", "en"), "about 1600 rupees once")

    def test_abbreviations_are_spelled(self):
        self.assertEqual(spoken("BPL कार्ड", "hi"), "बी पी एल कार्ड")

    def test_symbols_are_silent_and_length_is_capped(self):
        self.assertEqual(spoken("⚠ **सावधान** 🙏", "hi"), "सावधान")
        self.assertLessEqual(len(spoken("क" * 2000, "hi")), MAX_CHARS)


class PaperTest(unittest.TestCase):
    def test_finds_deadline_amount_and_scam_words(self):
        text = "Electricity Bill Notice\nPlease pay the amount Rs. 1,250 now\nLast date 15/12/2026 for payment\nShare OTP with agent"
        result = explain(text)
        self.assertTrue(result["readable"])
        self.assertEqual(result["deadline"], "15/12/2026")
        self.assertEqual(result["amount"], "₹1,250")
        self.assertTrue(result["scam_warning"])

    def test_too_little_text_is_unreadable(self):
        self.assertFalse(explain("~~ ..\n a")["readable"])


if __name__ == "__main__":
    unittest.main()
