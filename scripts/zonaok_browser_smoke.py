"""Offline browser smoke check; no federation requests."""
import sys
from playwright.sync_api import sync_playwright

def main():
    with sync_playwright() as p:
        for name in sys.argv[1:]:
            browser = getattr(p, name).launch(headless=True)
            try:
                page = browser.new_page()
                page.set_content("<title>ZonaOK browser check</title><p>ready</p>")
                if page.title() != "ZonaOK browser check" or page.locator("p").inner_text() != "ready":
                    raise RuntimeError(f"{name}: browser check failed")
                print(f"{name}: verified offline", flush=True)
            finally:
                browser.close()

if __name__ == "__main__":
    main()
