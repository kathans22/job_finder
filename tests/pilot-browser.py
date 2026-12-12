"""Run only through pilot-browser.mjs with two disposable loopback origins."""
import json
import sys
from playwright.sync_api import sync_playwright, expect

api, ui = (f"http://127.0.0.1:{int(port)}" for port in sys.argv[1:])
if api == ui:
    raise ValueError("Port collision")

with sync_playwright() as driver:
    browser = driver.chromium.launch(channel="chrome", headless=True)
    try:
        context = browser.new_context(service_workers="block")
        page = context.new_page()
        page.set_default_timeout(8000)
        page.route("**/*", lambda route: route.continue_() if route.request.url in
                   (api + "/probe", ui + "/probe") else route.abort())
        # Read the actual UI plan from its own server, then serve a test-only harness.
        plan = page.goto(ui + "/probe").json()
        if plan != {"read": "lastFour", "render": "textContent"}:
            raise ValueError("Invalid plan")
        html = """<output id="probe"></output><script>
          const plan = PLAN
          fetch('/probe').then(r=>r.json()).then(data=>{
            document.querySelector('#probe')[plan.render]=data[plan.read]
          })
        </script>""".replace("PLAN", json.dumps(plan))
        page.route(api + "/fixture", lambda r: r.fulfill(content_type="text/html", body=html))
        with page.expect_response(api + "/probe") as response:
            page.goto(api + "/fixture")
        if response.value.json() != {"lastFour": "1234"}:
            raise ValueError("Unexpected response fields")
        expect(page.locator("output")).to_have_text("1234")
        print("PASS")
    finally:
        browser.close()
