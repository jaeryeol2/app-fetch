/** 실제 프레임워크 테스트용 로컬 API 서버 */

import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ApiServer {
  baseURL: string;
  requests: Array<{ url: string; authorization?: string }>;
  close: () => Promise<void>;
}

/** 요청 경로를 그대로 이름으로 돌려주는 서버를 띄웁니다. */
export const startApiServer = async (): Promise<ApiServer> => {
  const requests: ApiServer['requests'] = [];
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    const url = req.url ?? '';
    requests.push({ url, authorization: req.headers.authorization });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ name: url.split('/').pop() }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
};
