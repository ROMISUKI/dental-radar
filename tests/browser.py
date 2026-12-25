"""Exercise the local or published site in a clean Chrome profile."""
import sys
from playwright.sync_api import sync_playwright, expect


def check(page,url):
    errors = []
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    response = page.goto(url)
    assert response.ok, response.status
    expect(page.locator('article').first).to_be_visible()
    n = page.evaluate('items.length')
    assert n > 0
    for width in (1280,390,320):
        page.set_viewport_size(dict(width=width,height=940))
        assert page.evaluate('document.body.scrollWidth<=innerWidth'), width
        assert page.evaluate('document.querySelector(".tabs").scrollWidth<=document.querySelector(".tabs").clientWidth'), width
    page.set_viewport_size(dict(width=390,height=880))
    page.locator('nav a[href="#bid"]').click()
    expect(page.locator('article').first.locator('.stage')).to_be_visible()
    page.locator('[data-tab="成交合同"]').click()
    assert all('成交' in text or '合同' in text for text in page.locator('.stage').all_text_contents())
    page.locator('nav a[href="#home"]').click()
    page.locator('[data-field="sort"]').select_option('score')
    values = list(map(int,page.locator('article .rating b').all_text_contents()))
    assert values==sorted(values,reverse=True)
    page.locator('[data-field="rank"]').select_option('60+')
    assert all(int(v)>=60 for v in page.locator('article .rating b').all_text_contents())
    card = page.locator('article').first
    tag = card.locator('[data-tag]').first.get_attribute('data-tag')
    card.locator('[data-tag]').first.click()
    expect(page.locator('[data-field="tag"]')).to_have_value(tag)
    assert all(tag in tags for tags in page.locator('article .tags').all_text_contents())
    card.locator('.mark').click()
    address = card.locator('.headline').get_attribute('href')
    page.reload()
    page.locator('nav a[href="#saved"]').click()
    expect(page.locator('article')).to_have_count(1)
    expect(card.locator('.headline')).to_have_attribute('href',address)
    card.locator('.headline').click()
    expect(page.locator('dialog[open] progress')).to_have_count(5)
    assert page.locator('dialog .external').first.get_attribute('href').startswith('https://')
    page.keyboard.press('Escape')
    page.locator('nav a[href="#sources"]').click()
    expect(page.locator('[data-channel]')).to_have_count(page.evaluate('Object.keys(store.sources).length'))
    page.locator('[data-channel="whuss-tender"]').click()
    expect(page.locator('[data-field="source"]')).to_have_value('武大口腔')
    page.locator('[data-reset]').click()
    chain = page.evaluate("items.find(x=>x.chain)?.chain")
    if chain:
        page.goto(url+'#item/'+chain[0])
        expect(page.locator('.chain a')).to_have_count(len(chain))
        page.locator('.chain a').last.click()
        expect(page.locator('.chain a[aria-current]')).to_have_attribute('href','#item/'+chain[-1])
        page.locator('[data-close]').click()
    page.locator('#about').click()
    expect(page.locator('dialog tbody tr')).to_have_count(8)
    assert not errors, errors
    print(f'Chrome OK: {url}, {n} items, 3 widths, filters, local favorites, sources, detail and scores')


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='chrome')
        try:
            check(browser.new_page(),sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8000/')
        finally:
            browser.close()
