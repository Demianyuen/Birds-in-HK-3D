import { beforeEach, describe, expect, it } from 'vitest';
import { buildUpstreamUrl } from '../api/proxy';

beforeEach(() => { process.env.CSDI_3D_API_KEY = 'dummy'; });

describe('map proxy', () => {
  it('passes the paths the map really uses', async () => {
    expect(await buildUpstreamUrl('csdi-3d', 'building/Data/F_Tile_+4_3_0/F_Tile_+4_3_0+R9_0.json')).toContain('/3dsd/WGS84/building/Data/F_Tile_+4_3_0/');
    expect(await buildUpstreamUrl('landsd-3dvis', 'tileset.json')).toContain('/3dtiles/f2/tileset.json');
    expect(await buildUpstreamUrl('terrain-elevation', '14/13385/7135.png')).toBe('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/13385/7135.png');
    expect(await buildUpstreamUrl('landsd-map', 'basemap/16/1/2.png')).toContain('/xyz/basemap/WGS84/16/1/2.png');
  });

  it.each([
    '../../evil/x.html', '%2e%2e/%2e%2e/evil/x.png', '.%09./.%09./evil/x.png', '.\t./.\t./evil/1.png', '\\\\evil.example/x.png',
    'a/%252e%252e/%252e%252e/x.json', 'x.html', 'x.svg', '14/1/2.png?x=1', '14/1/2.png#x', 'https://evil.example/x.json', './x.json',
  ])('refuses %s everywhere', async route => {
    for (const service of ['csdi-3d', 'landsd-3dvis', 'terrain-elevation', 'landsd-map', 'road-data'] as const) {
      await expect(buildUpstreamUrl(service, service === 'landsd-map' ? `basemap/${route}` : route)).rejects.toThrow('Invalid map route');
    }
  });
});
