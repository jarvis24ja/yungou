// 网站运行时配置。直接编辑 site/config.js 后刷新即可。请勿在浏览器端填写密钥。
window.YUNGOU = {
  apiBase: '', // 例 '/api/v1' 或 'https://api.example.com/api/v1'
  timeout: 8000,
  fallback: true, // 联调时设为 false 即可明确显示请求错误
  start: '3421:9862',
  tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap contributors',
  attributionUrl: 'https://www.openstreetmap.org/copyright',
  routes: {
    catalog: '/catalog',
    craft: '/crafts/{id}',
    province: '/provinces/{id}',
    building: '/buildings/{id}',
    ask: '/ask'
  },
  enableAI: false
}
