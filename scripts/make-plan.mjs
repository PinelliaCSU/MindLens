import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';

const file = resolve('submission/product-plan.md');
const content = await readFile(file, 'utf8');
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const inline = s => escape(s).replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2">$1</a>');
const pages = content.split(/\r?\n---\r?\n/);
async function pageHtml(markdown, index) {
  const blocks = [];
  const lines = markdown.split(/\r?\n/).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('|') && /^\|[\s|:-]+\|$/.test(lines[i+1] || '')) {
      const row = (s, tag) => '<tr>' + s.slice(1,-1).split('|').map(cell => '<'+tag+'>'+inline(cell.trim())+'</'+tag+'>').join('') + '</tr>';
      const headings = row(line, 'th');
      const rows = [];
      i++;
      while (lines[i+1]?.startsWith('|')) rows.push(row(lines[++i], 'td'));
      blocks.push('<table><thead>'+headings+'</thead><tbody>'+rows.join('')+'</tbody></table>');
      continue;
    }
    const img = /^!\[([^\]]+)\]\((screenshots\/[\w-]+\.png)\)$/.exec(line);
    if (img) {
      const data = await readFile(join(dirname(file), img[2]));
      blocks.push('<figure><img src="data:image/png;base64,' + data.toString('base64') + '"/><figcaption>' + escape(img[1]) + '</figcaption></figure>');
    } else if (line.startsWith('# ')) blocks.push('<h1>' + inline(line.slice(2)) + '</h1>');
    else if (line.startsWith('## ')) blocks.push('<h2>' + inline(line.slice(3)) + '</h2>');
    else if (line.startsWith('### ')) blocks.push('<h3>' + inline(line.slice(4)) + '</h3>');
    else if (line.startsWith('> ')) blocks.push('<blockquote>' + inline(line.slice(2)) + '</blockquote>');
    else blocks.push('<p>' + inline(line) + '</p>');
  }
  return '<section><header>见异 MindLens <span>产品说明计划书</span></header><main>' + blocks.join('') + '</main><footer>CodeRunZH · AI × 知识与探索 <span>' + (index+1) + ' / ' + pages.length + '</span></footer></section>';
}
const html = (await Promise.all(pages.map(pageHtml))).join('');
const browser = await chromium.launch({channel:process.env.CHECK_BROWSER || 'chrome'});
try {
  const page = await browser.newPage();
  await page.setContent('<html lang="zh-CN"><meta charset="utf-8"><title>见异 MindLens · 产品说明计划书</title><style>' +
    '@page{size:A4;margin:0}*{box-sizing:border-box}body{width:210mm;margin:0;color:#263649;font:11pt/1.7 "Microsoft YaHei","Noto Sans CJK SC",sans-serif}section{height:297mm;padding:14mm 17mm 12mm;display:flex;flex-direction:column;break-after:page}section:last-child{break-after:auto}header,footer{display:flex;align-items:center;justify-content:space-between;font-size:9pt;color:#516174}header{font-weight:700;border-bottom:.65pt solid #bfcbd2;padding-bottom:2.8mm}footer{margin-top:auto;border-top:.5pt solid #bfcbd2;padding-top:3mm}main{padding-top:8mm}h1{font-size:23pt;color:#183c83;letter-spacing:-.65pt;line-height:1.28;margin:0 0 3mm}h2{font-size:14.5pt;margin:0 0 5mm;line-height:1.45}h3{font-size:13pt;margin:5.5mm 0 1.3mm;color:#152e4f}p{margin:2mm 0}figure{margin:5mm 0 2mm}img{width:100%;max-height:96mm;object-fit:contain;display:block;border:.5pt solid #d6e0ea;background:#f7f9fb}figcaption{font-size:8.5pt;color:#536973;margin:1.6mm 0 0}blockquote{margin:4mm 0;padding:3mm 4mm;background:#edf3fb;border-radius:2mm;font-size:11pt}a{white-space:nowrap;color:#174d9e;text-decoration:underline;text-underline-offset:2px}table{width:100%;border-collapse:collapse;margin:4mm 0;font-size:10pt;line-height:1.55}th,td{text-align:left;vertical-align:top;padding:2.3mm 2.5mm;border-bottom:.5pt solid #cbd6e2}th{background:#edf3f9;color:#244569}th:first-child{width:24%}th:nth-child(2){width:37%}</style>' + html + '</html>');
  await page.evaluate(() => document.fonts.ready);
  const overlaps = await page.locator('section').evaluateAll(sections => sections.map(s => s.querySelector('main').getBoundingClientRect().bottom > s.querySelector('footer').getBoundingClientRect().top - 2));
  if (overlaps.some(Boolean)) throw new Error('正文与页脚重叠，请调整计划书分页。');
  await page.pdf({path:resolve('submission/product-plan.pdf'),printBackground:true,preferCSSPageSize:true,tagged:true});
} finally { await browser.close(); }
