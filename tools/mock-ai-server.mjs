// 启动假 AI 接口（仅供本地测试 AI 管线/界面）：node tools/mock-ai-server.mjs [port]
import { startMockAnthropic } from '../tests/mock-anthropic.js';
const { port } = await startMockAnthropic({ port: +(process.argv[2] || 8799), delayMs: 400 });
console.log('mock anthropic on', port);
