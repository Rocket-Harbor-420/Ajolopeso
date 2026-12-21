import importlib.util
import pathlib
import unittest
from urllib.request import Request

spec = importlib.util.spec_from_file_location(
    "check_public_pages", pathlib.Path(__file__).with_name("check-public-pages.py")
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PublicPageChecks(unittest.TestCase):
    def test_excludes_tracking_api_external_and_duplicates(self):
        html = """
        <a href="/api/v1/marketing/click?campaign=x">tracked</a>
        <a href="/api/private">api</a>
        <a href="/page?utm_source=x">campaign</a>
        <a href="https://elsewhere.example/page">external</a>
        <a href="/page#section">page</a><a href="/page">duplicate</a>
        <a href="#top">anchor</a><a href="mailto:team@example.com">email</a>
        """
        self.assertEqual(module.public_links("https://example.com/", html),
                         ["https://example.com/page"])

    def test_redirect_blocks_tracking_and_other_origins(self):
        handler = module.SameOriginRedirect(("https", "example.com"))
        request = Request("https://example.com/")
        for target in ("https://example.com/api/click", "https://example.com/page?campaign=x",
                       "https://elsewhere.example/page"):
            with self.subTest(target=target), self.assertRaises(ValueError):
                handler.redirect_request(request, None, 302, "Found", {}, target)


if __name__ == "__main__":
    unittest.main()
