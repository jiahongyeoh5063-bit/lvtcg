import { readinessResponseSchema, type ReadinessResponse } from '@lvtcg/shared';
import { useEffect, useState } from 'react';

/** 占位页面：只检查前端 → 代理 → API → 数据库这条链路是否通畅。真正的界面在第七阶段实现。 */
export function App() {
  const [health, setHealth] = useState<ReadinessResponse | 'error' | null>(null);

  useEffect(() => {
    fetch('/api/v1/health/ready')
      .then((r) => r.json())
      .then((json) => setHealth(readinessResponseSchema.parse(json)))
      .catch(() => setHealth('error'));
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui', padding: 32 }}>
      <h1>LVTCG Store</h1>
      <p>Customer website — UI arrives in phase 7.</p>
      <pre>{health === null ? 'Checking API…' : JSON.stringify(health, null, 2)}</pre>
    </main>
  );
}
