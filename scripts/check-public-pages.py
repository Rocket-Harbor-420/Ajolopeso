"""Check same-origin public pages without triggering campaign tracking routes."""
import argparse
import json
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener


class PageLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.links.append(dict(attrs).get("href", ""))


class SameOriginRedirect(HTTPRedirectHandler):
    def __init__(self, origin):
        self.origin = origin

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urlparse(newurl)
        if (target.scheme, target.netloc) != self.origin or target.path.startswith("/api/") or target.query:
            raise ValueError("Redirect to non-public or tracked route blocked")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def public_links(base_url, html):
    base = urlparse(base_url)
    links = PageLinks()
    links.feed(html)
    urls = []
    for href in links.links:
        if not href or href.startswith("#"):
            continue
        url = urljoin(base_url, href).split("#", 1)[0]
        target = urlparse(url)
        if (target.scheme, target.netloc) != (base.scheme, base.netloc):
            continue
        if target.query or target.path.startswith("/api/") or url in urls or url == base_url:
            continue
        urls.append(url)
    return urls


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/")
    parser.add_argument("--limit", type=int, default=40)
    args = parser.parse_args()
    base = urlparse(args.base)
    if base.scheme != "https" or not base.netloc or base.query or base.path.startswith("/api/"):
        parser.error("Use an HTTPS base URL without query parameters")
    opener = build_opener(SameOriginRedirect((base.scheme, base.netloc)))

    def fetch(url):
        with opener.open(Request(url, headers={"User-Agent": "Ajolopeso-Public-Health/1.0"}), timeout=20) as response:
            return response.status, response.read()

    status, body = fetch(args.base)
    urls = public_links(args.base, body.decode("utf-8", errors="replace"))
    results = [{"url": args.base, "status": status}]
    for url in urls[:max(0, args.limit)]:
        try:
            code, _ = fetch(url)
            results.append({"url": url, "status": code})
        except Exception as exc:
            results.append({"url": url, "error": str(exc)})
    print(json.dumps({"checked_at": datetime.now(timezone.utc).isoformat(), "purpose": "diagnostic", "results": results}, ensure_ascii=False, indent=2))
    return int(any("error" in result for result in results))


if __name__ == "__main__":
    raise SystemExit(main())
