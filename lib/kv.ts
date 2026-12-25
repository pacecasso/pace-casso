import { redis, redisConfigured } from "./redisRest";

/**
 * The few storage commands rewards and profiles need: the live site keeps them
 * in Redis, tests and a local copy of the site in memory.
 */
export type Kv = {
  get(key: string): Promise<string | null>;
  /** `seconds`: forget it after that long */
  set(key: string, value: string, seconds?: number): Promise<void>;
  /** stores only if the key is free and says whether it did */
  setNew(key: string, value: string): Promise<boolean>;
  /** reads and removes in one go, so a value can be used once */
  take(key: string): Promise<string | null>;
  del(key: string): Promise<void>;
  /**
   * Takes all the keys for `who`, unless someone else already holds `need` or
   * more of them: then nothing is taken and that holder is returned. One step,
   * so two requests at the same moment cannot both win.
   */
  takeMarks(keys: string[], who: string, need: number): Promise<string | null>;
  /** counts up, starting again an hour after the first */
  hit(key: string): Promise<number>;
  /** a small table under one key */
  hset(key: string, field: string, value: string): Promise<void>;
  hall(key: string): Promise<Record<string, string>>;
  hdel(key: string, field: string): Promise<void>;
};

const TAKE_MARKS = `
local held = redis.call('MGET', unpack(KEYS))
local count = {}
for i = 1, #KEYS do
  local h = held[i]
  if h and h ~= ARGV[1] then
    count[h] = (count[h] or 0) + 1
    if count[h] >= tonumber(ARGV[2]) then return h end
  end
end
for i = 1, #KEYS do
  if not held[i] then redis.call('SET', KEYS[i], ARGV[1]) end
end
return false`;

const redisKv: Kv = {
  get: (key) => redis<string | null>(["GET", key]),
  set: async (key, value, seconds) => {
    await redis(seconds ? ["SET", key, value, "EX", seconds] : ["SET", key, value]);
  },
  setNew: async (key, value) => (await redis<string | null>(["SET", key, value, "NX"])) === "OK",
  take: (key) => redis<string | null>(["GETDEL", key]),
  del: async (key) => {
    await redis(["DEL", key]);
  },
  takeMarks: async (keys, who, need) => (keys.length ? redis<string | null>(["EVAL", TAKE_MARKS, keys.length, ...keys, who, need]) : null),
  hit: async (key) => {
    const n = await redis<number>(["INCR", key]);
    if (n === 1) await redis(["EXPIRE", key, 3600]);
    return n;
  },
  hset: async (key, field, value) => {
    await redis(["HSET", key, field, value]);
  },
  hall: async (key) => {
    const flat = (await redis<string[] | null>(["HGETALL", key])) ?? [];
    const out: Record<string, string> = {};
    for (let i = 0; i + 1 < flat.length; i += 2) out[flat[i]] = flat[i + 1];
    return out;
  },
  hdel: async (key, field) => {
    await redis(["HDEL", key, field]);
  },
};

export function memoryKv(): Kv {
  const kept = new Map<string, { v: string; until: number }>();
  const tables = new Map<string, Record<string, string>>();
  const get = (k: string) => {
    const e = kept.get(k);
    if (e && e.until > Date.now()) return e.v;
    kept.delete(k);
    return null;
  };
  const set = (k: string, v: string, seconds?: number) => void kept.set(k, { v, until: seconds ? Date.now() + seconds * 1000 : Infinity });
  return {
    get: async (k) => get(k),
    set: async (k, v, s) => set(k, v, s),
    setNew: async (k, v) => (get(k) !== null ? false : (set(k, v), true)),
    take: async (k) => {
      const v = get(k);
      kept.delete(k);
      return v;
    },
    del: async (k) => {
      kept.delete(k);
      tables.delete(k);
    },
    takeMarks: async (keys, who, need) => {
      const count = new Map<string, number>();
      for (const k of keys) {
        const h = get(k);
        if (h === null || h === who) continue;
        count.set(h, (count.get(h) ?? 0) + 1);
        if (count.get(h)! >= need) return h;
      }
      for (const k of keys) if (get(k) === null) set(k, who);
      return null;
    },
    hit: async (k) => {
      const n = Number(get(k) ?? 0) + 1;
      set(k, String(n), 3600);
      return n;
    },
    hset: async (k, f, v) => void tables.set(k, { ...tables.get(k), [f]: v }),
    hall: async (k) => ({ ...tables.get(k) }),
    hdel: async (k, f) => void delete tables.get(k)?.[f],
  };
}

/** a local copy of the site forgets everything on restart; the live site must never do that */
export function kv(): Kv | null {
  if (redisConfigured()) return redisKv;
  if (process.env.NODE_ENV === "production") return null;
  // on globalThis: `next dev` loads this file once per endpoint
  const g = globalThis as { __pacecassoKv?: Kv };
  return (g.__pacecassoKv ??= memoryKv());
}
