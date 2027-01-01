'use client';

import { appFetch } from 'app-fetch';
import { useEffect, useState } from 'react';

export function Client() {
  const [text, setText] = useState('client=loading');
  useEffect(() => {
    appFetch('/api/echo', { baseURL: '/', method: 'post', body: { from: 'client' } })
      .getData()
      .then((data) => setText(`client=${data.from}`));
  }, []);
  return <p id="client">{text}</p>;
}
