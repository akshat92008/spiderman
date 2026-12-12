export type AssetKey = 'city' | 'hero' | 'gangster' | 'empire' | 'district' | 'skyline';
export type AssetStatusMap = Record<AssetKey, { state: 'loading' | 'ready' | 'error'; detail: string }>;
let status: AssetStatusMap = {
  city: { state: 'loading', detail: 'NYC GLB' },
  hero: { state: 'loading', detail: 'Meshy Spider-Man rig' },
  gangster: { state: 'loading', detail: 'Gangster 2255 and animations' },
  empire: { state: 'loading', detail: 'Empire State Building' },
  district: { state: 'loading', detail: 'Supplied modular city FBX' },
  skyline: { state: 'loading', detail: 'Supplied Manhattan OBJ and atlas' },
};
export function getAssetStatus(): AssetStatusMap { return status; }
export function reportAsset(key: AssetKey, state: 'loading' | 'ready' | 'error', detail: string): void {
  if (status[key].state === state && status[key].detail === detail) return;
  status = { ...status, [key]: { state, detail } };
  if (typeof window !== 'undefined') {
    document.documentElement.setAttribute('data-asset-' + key, state);
    document.documentElement.setAttribute('data-asset-' + key + '-detail', detail);
    console.info('[skyline asset]', key, state, detail);
    window.dispatchEvent(new Event('skyline-asset-status'));
  }
}
