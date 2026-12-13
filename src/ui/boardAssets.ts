import { BOARD_ASSET_APP_VERSION, BOARD_ASSET_BASE_PATH } from './board-registry';
export * from './board-registry';
/**
 * Vite supplies BASE_URL at build time.  Keeping this lookup defensive also
 * lets the pure URL helper run in Vitest/Node, where `import.meta.env` may not
 * exist.
 */
interface ViteRuntimeEnv {
  BASE_URL?: string;
  VITE_BUILD_ID?: string;
}

/*
 * Keep these as direct property reads. Vite statically replaces
 * `import.meta.env.KEY`; reading `env` through a cast leaves the production
 * bundle without BASE_URL/VITE_BUILD_ID and breaks project-scoped Pages URLs.
 */
const VITE_BASE_URL = import.meta.env.BASE_URL;
const VITE_BUILD_ID = import.meta.env.VITE_BUILD_ID;

function viteRuntimeEnv(): ViteRuntimeEnv {
  return {
    BASE_URL: VITE_BASE_URL,
    VITE_BUILD_ID,
  };
}

/** Build-time Vite BASE_URL, exported for UI adapters that need the same base. */
export const BASE_URL = viteRuntimeEnv().BASE_URL ?? '/';


export interface BoardAssetUrlOptions {
  /** Vite BASE_URL or an explicit deployment sub-path. */
  baseUrl?: string;
  /** Release version used for cache invalidation. */
  appVersion?: string;
  /** Optional CI/local build id for a second cache-busting dimension. */
  buildId?: string | null;
}

function stripLeadingRelativeMarkers(path: string): string {
  return path.replace(/^\.\//u, '').replace(/^\/+?/u, '');
}

function withBoardAssetBase(path: string): string {
  const boardPrefix = `${BOARD_ASSET_BASE_PATH}/`;
  return path === BOARD_ASSET_BASE_PATH || path.startsWith(boardPrefix) ? path : `${boardPrefix}${path}`;
}

function appendCacheBust(url: string, appVersion: string, buildId: string | null | undefined): string {
  const params = new URLSearchParams();
  if (appVersion.length > 0) params.set('v', appVersion);
  if (buildId) params.set('b', buildId);
  const encoded = params.toString();
  return encoded.length > 0 ? `${url}${url.includes('?') ? '&' : '?'}${encoded}` : url;
}

/**
 * Resolve a registry-relative path against Vite BASE_URL and add cache busting.
 * No DOM, Phaser, GameState, or RNG access occurs here.
 */
export function resolveBoardAssetUrl(
  assetPath: string,
  options: BoardAssetUrlOptions = {},
): string {
  if (typeof assetPath !== 'string' || assetPath.length === 0) {
    throw new Error('Board asset path must be a non-empty string');
  }

  const baseUrl = options.baseUrl ?? BASE_URL;
  const appVersion = options.appVersion ?? BOARD_ASSET_APP_VERSION;
  const buildId = options.buildId === undefined ? viteRuntimeEnv().VITE_BUILD_ID : options.buildId;
  const path = stripLeadingRelativeMarkers(assetPath);
  // An explicitly absolute URL is useful for an integration test or a host
  // supplied CDN.  It must not be prefixed with the local board directory.
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/iu.test(assetPath)) {
    return appendCacheBust(assetPath, appVersion, buildId);
  }
  const resolvedPath = withBoardAssetBase(path);
  const base = baseUrl.length === 0 ? '/' : baseUrl;
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return appendCacheBust(`${normalizedBase}${resolvedPath}`, appVersion, buildId);
}

export const boardAssetUrl = resolveBoardAssetUrl;
export const getBoardAssetUrl = resolveBoardAssetUrl;
