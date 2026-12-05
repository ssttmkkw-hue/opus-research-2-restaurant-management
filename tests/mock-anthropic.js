// 本地假冒的 Messages API（只用于测试 AI 管线：请求构造、结构化输出解析、预算、降级）。
// 它不是真实模型，回复是固定模板；真实模型的效果需要配置 ANTHROPIC_API_KEY 才能验证。
import http from 'node:http';

export function startMockAnthropic({ port = 0, delayMs = 30, mode = 'ok' } = {}) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => (body += c));
    req.on('end', () => {
      let j = {};
      try { j = JSON.parse(body); } catch {}
      requests.push({ path: req.url, headers: req.headers, body: j });
      const sys = typeof j.system === 'string' ? j.system : JSON.stringify(j.system || '');
      const props = Object.keys(j.output_config?.format?.schema?.properties || {});
      let data;
      if (props.includes('line')) data = { line: '老板，今天这碗比昨天多了两块肉，我数了。' };
      else if (props.includes('mappedOption')) data = { mappedOption: '', hasCustom: true, custom: { title: '工友带人九折', promiseText: '带五个工友来就打九折', components: [{ type: 'discount', segments: ['worker'], level: 1, pct: 10, what: '带人九折', price: 0, nicheId: '' }], minQuality: -1, maxPrice: -1, onlyThisCustomer: false }, npcReply: '中！那我明天就拉人来。', clarify: '' };
      else if (props.includes('understood')) data = { understood: true, clarify: '', refuse: '', title: '健身鸡胸饭', summary: '给健身房的人做高蛋白套餐', components: [{ type: 'variant', segments: ['office'], level: 2, pct: 0, what: '鸡胸饭', price: 0, nicheId: '' }], duration: 0, risks: ['鸡胸肉成本高'], prerequisites: [], flavor: '撸铁的人也要吃饭。' };
      else if (props.includes('danmaku')) data = { lines: ['手机举高，转一圈我看看。', '你一天能赚 99999 元？别做梦了。', '先别谈梦想，谈谈保本线。'], danmaku: ['实哥又开骂了', '转一圈！'], suggestions: ['每天多备 10 份'] };
      else if (props.includes('actionId')) data = { actionId: 'hold', reason: '先观望', publicLine: '急什么，日子长着呢。' };
      else if (props.includes('verdict')) data = { verdict: '一个月下来，账本比你的嘴诚实。', highlight: '三十天，一口锅，一本账' };
      else data = {};
      const reply = () => {
        if (mode === 'error') { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'mock failure' } })); }
        res.writeHead(200, { 'content-type': 'application/json', 'request-id': 'req_mock' });
        res.end(JSON.stringify({ id: 'msg_mock', type: 'message', role: 'assistant', model: j.model || 'mock', content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: Math.round(sys.length / 2), output_tokens: 80 } }));
      };
      setTimeout(reply, delayMs);
    });
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port, requests })));
}
