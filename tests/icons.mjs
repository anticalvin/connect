// Renders the PNG icons and the share image from icon.svg. Run after changing the mark.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const svg = readFileSync('public/icon.svg', 'utf8'), b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage()
const shot = async (html, w, h, path) => { await p.setViewportSize({ width: w, height: h }); await p.setContent(`<style>body{margin:0}svg{display:block;width:100%;height:auto}</style>${html}`); await p.screenshot({ path }) }
for (const s of [180, 192, 512]) await shot(svg.replace(/rx="112"/, s === 180 ? '' : 'rx="112"'), s, s, `public/icon-${s}.png`)
await shot(svg.replace(/rx="112"/, '').replace('viewBox="0 0 512 512"', 'viewBox="-60 -60 632 632"').replace('<rect ', '<rect x="-60" y="-60" ').replace('width="512" height="512"', 'width="632" height="632"'), 512, 512, 'public/icon-mask.png')
await shot(`<div style="width:1200px;height:630px;background:#141513;color:#f3f0e6;font:650 84px/1.02 system-ui;letter-spacing:-.035em;padding:80px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between"><div style="width:130px">${svg}</div>Every subject has a living place to talk about it.</div>`, 1200, 630, 'public/og.png')
await b.close()
