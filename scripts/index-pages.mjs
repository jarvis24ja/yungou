import fs from 'node:fs'
const escape = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const descriptions = {
  9862: '全国交互地图',
  9876: '福建近景',
  9890: '清屏地图',
  9810: '福建图集',
  10290: '闽南风貌区',
  10307: '闽西风貌区',
  10274: '村落及建筑详情',
  10557: '基因库概览',
  10647: '文献与课题',
  10713: '建筑实例检索',
  10324: '燕尾脊图文',
  9794: '七大片区',
  10079: '华东片区',
  10157: '福建省',
  10194: '闽南民居',
  10236: '构件分类',
  9908: '燕尾脊',
  10048: '红瓦屋面',
  9943: '出丁墙',
  9978: '绿釉花窗',
  10013: '山墙灰塑',
  10521: '智能识别',
  10532: '复合检索',
  15943: '智能生成入口',
  10371: '问答推荐',
  10337: '建筑分析',
  10348: '收起侧栏',
  10360: '技艺识别',
  10384: '识别任务',
  10425: '构件标注',
  10467: '量性评价',
  10398: '修复对比',
  10497: '生成示例'
}
export function buildIndex() {
  const frames = JSON.parse(fs.readFileSync('data/design.json'))
  const grouped = Object.groupBy(frames, (f) => f.name.slice(0, 4))
  let html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>云构 · 页面索引</title>
<style>*{box-sizing:border-box}body{font:15px/1.7 system-ui;background:#030b0c;color:#eaf5f3;max-width:1100px;margin:auto;padding:5vh 4vw}a{text-decoration:none;color:#41ffd9}section{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:.7rem}section a{padding:18px;border:1px solid #21423e;border-radius:12px;background:#081414}section a:hover{border-color:#41ffd9}h2{font-size:19px;margin:2em 0 10px}b{display:block;color:#fff;font-size:17px}small{display:block;color:#829f9f}p{color:#aec7c5}</style>
<a href="00 使用说明.html">使用说明</a>　<a href="site/index.html">网站首页 ↗</a><h1>云构 · 页面索引</h1><p>共 ${frames.length} 张业务画板。点击任意卡片，在新标签页打开本地页面。画板同名时以节点编号区分。</p>`
  for (const key of Object.keys(grouped).sort(
    (a, b) =>
      ['村落谱系', '数字基因', '营造技艺', '智能问答'].indexOf(a) -
      ['村落谱系', '数字基因', '营造技艺', '智能问答'].indexOf(b)
  )) {
    html += '<h2>' + escape(key) + '</h2><section>'
    for (const f of grouped[key].sort((a, b) => a.name.localeCompare(b.name, 'zh', { numeric: true }))) {
      html +=
        '<a target="_blank" rel="noopener" href="site/index.html#/' +
        escape(f.id) +
        '">' +
        escape(f.name) +
        '<b>' +
        escape(descriptions[f.id.split(':')[1]] || '打开画板') +
        '</b><small>' +
        escape(f.id) +
        '</small></a>'
    }
    html += '</section>'
  }
  fs.writeFileSync('页面索引.html', html + '</html>')
}
