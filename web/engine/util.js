// 작은 공용 도우미

const loaded = new Map();

/** 일반 <script> 를 한 번만 불러온다 (전역 변수를 만드는 라이브러리용) */
export function loadScript(src) {
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => { loaded.delete(src); reject(new Error('구성 요소를 불러오지 못했어요: ' + src.split('/').pop())); };
      document.head.append(s);
    }));
  }
  return loaded.get(src);
}
