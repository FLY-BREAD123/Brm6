// 렌더(또는 .env)에서 받는 값. 꼭 필요한 건 DISCORD_TOKEN 하나뿐이다.
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

const clean = (v) => (v ?? '').trim().replace(/^["']|["']$/g, '').replace(/^Bot\s+/i, '');

export const env = {
  token: clean(process.env.DISCORD_TOKEN),
  port: Number(process.env.PORT) || 3000,
  // 렌더가 자동으로 넣어 주는 내 주소. 무료 서비스가 잠들지 않게 스스로 두드릴 때 쓴다.
  publicUrl: (process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''),
  keepAwake: process.env.KEEP_AWAKE !== '0',
  // 아래 둘은 시험용. 평소에는 건드릴 일이 없다.
  discordApi: process.env.DISCORD_API || 'https://discord.com/api',
  robloxBase: process.env.ROBLOX_BASE || '',
};
