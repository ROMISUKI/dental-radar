"""Exercise the local or published site in a clean Chrome profile."""
import sys
from playwright.sync_api import sync_playwright, expect


def themes(page):
    root = page.locator('html')
    trigger = page.locator('#theme')
    initial = root.get_attribute('data-theme')
    card = page.locator('article').first
    article_id = card.get_attribute('data-id')
    page.evaluate('window.scrollTo(0, 540)')
    position = page.evaluate('window.scrollY')
    trigger.click()
    expect(page.locator('#theme-options button')).to_have_count(4)
    page.locator('#theme-options [value="pear"]').hover()
    expect(root).to_have_attribute('data-theme','pear')
    page.keyboard.press('Escape')
    expect(root).to_have_attribute('data-theme',initial)
    palettes = set()
    for name in ('bamboo','blue','pear','night'):
        trigger.click()
        page.locator(f'#theme-options [value="{name}"]').click()
        expect(root).to_have_attribute('data-theme',name)
        expect(page.locator('#palette')).not_to_be_visible()
        colors = page.evaluate("""() => ['.sidebar','article','.headline','nav [aria-current]'].map(
            s => getComputedStyle(document.querySelector(s))[s==='.headline'?'color':'backgroundColor'])""")
        palettes.add(tuple(colors))
        expect(card).to_have_attribute('data-id',article_id)
        assert page.evaluate('window.scrollY') == position
    assert len(palettes) == 4
    page.reload()
    expect(root).to_have_attribute('data-theme','night')
    expect(card).to_be_visible()


def check(page,url):
    errors = []
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    response = page.goto(url)
    assert response.ok, response.status
    expect(page.locator('article').first).to_be_visible()
    n = page.evaluate('items.length')
    assert n > 0
    themes(page)
    page.locator('nav a[href="#picks"]').click()
    expect(page.locator('article').first).to_be_visible()
    assert all(int(v)>=80 for v in page.locator('article .rating b').all_text_contents())
    page.locator('nav a[href="#home"]').click()
    first_day = page.locator('.day').first
    first_date = page.evaluate('items[0].date')
    expect(first_day.locator('[data-fold]')).to_have_attribute('data-fold',first_date)
    first_day.locator('[data-fold]').click()
    expect(first_day.locator('article')).to_have_count(0)
    first_day.locator('[data-fold]').click()
    expect(first_day.locator('article').first).to_be_visible()
    page.locator('#more').click()
    ids = page.locator('article').evaluate_all('nodes=>nodes.map(n=>n.dataset.id)')
    assert ids == page.evaluate('items.slice(0,40).map(x=>x.id)')
    page.keyboard.press('/')
    expect(page.locator('input[type=search]')).to_be_focused()
    page.locator('input[type=search]').fill('武大口腔 采购')
    expect(page.locator('article').first).to_be_visible()
    assert all('武大口腔' in s for s in page.locator('.publisher').all_text_contents())
    page.locator('nav a[href="#home"]').click()
    for width in (1280,860,700,390,320):
        page.set_viewport_size(dict(width=width,height=940))
        if width == 390:
            page.locator('.phone-actions [data-filters]').click()
        expect(page.locator('.tabs')).to_be_visible()
        assert page.evaluate('document.body.scrollWidth<=innerWidth'), width
        assert page.evaluate('document.querySelector(".tabs").scrollWidth<=document.querySelector(".tabs").clientWidth'), width
        assert page.evaluate('document.querySelector(".sidebar").scrollWidth<=document.querySelector(".sidebar").clientWidth'), width
        if width < 700:
            expect(page.locator('nav .closing')).to_be_hidden()
            expect(page.locator('nav .picks')).to_be_hidden()
    page.set_viewport_size(dict(width=390,height=880))
    page.locator('#theme').click()
    page.locator('#theme-options [value=blue]').click()
    expect(page.locator('html')).to_have_attribute('data-theme','blue')
    page.locator('nav a[href="#bid"]').click()
    expect(page.locator('article').first.locator('.stage')).to_be_visible()
    page.locator('.phone-actions [data-filters]').click()
    page.locator('[data-tab="成交合同"]').click()
    expect(page.locator('article').first.locator('.stage')).to_be_visible()
    assert all('成交' in text or '合同' in text for text in page.locator('.stage').all_text_contents())
    page.locator('nav a[href="#home"]').click()
    page.locator('[data-field="sort"]').select_option('score')
    values = list(map(int,page.locator('article .rating b').all_text_contents()))
    assert values==sorted(values,reverse=True)
    page.locator('.phone-actions [data-filters]').click()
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
    expect(page.locator('html')).to_have_attribute('data-theme','blue')
    page.locator('nav a[href="#saved"]').click()
    expect(page.locator('article')).to_have_count(1)
    expect(card.locator('.headline')).to_have_attribute('href',address)
    card.locator('.headline').click()
    expect(page.locator('dialog[open] progress')).to_have_count(5)
    assert page.locator('dialog .external').first.get_attribute('href').startswith('https://')
    page.keyboard.press('Escape')
    page.reload()
    expect(page.locator('article.read')).to_have_count(1)
    page.locator('#unread').click()
    expect(page.locator('article')).to_have_count(0)
    page.locator('#unread').click()
    expect(page.locator('article')).to_have_count(1)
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
    print(f'Chrome OK: {url}, {n} items, 5 widths, 4 themes, timeline, search, filters, read state, local favorites, sources, detail and scores')


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='chrome')
        try:
            check(browser.new_page(),sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8000/')
        finally:
            browser.close()
