import { appFetch } from 'app-fetch';
import { Client } from './client';

export const dynamic = 'force-dynamic';

const api = appFetch.create({ baseURL: process.env.API_URL, totalTimeout: 5000 });

export default async function Page() {
  // Next.js가 패치한 fetch에 next 옵션이 그대로 전달되어 데이터 캐시가 동작해야 합니다.
  const cached = await api('/cached', { next: { revalidate: 3600 } }).getData();
  const fresh = await api('/fresh', { cache: 'no-store' }).getData();
  return (
    <main>
      <p>{`cached=${cached.count} fresh=${fresh.count}`}</p>
      <Client />
    </main>
  );
}
