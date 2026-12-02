import LensViewer from './viewer';
import Optics from './optics';

function metrics(overrides={}){
  const viewer=Object.create(LensViewer.prototype);
  viewer.options={widthMm:52,heightMm:38,index:1.60,bridgeMm:18,pairMode:true,prescriptions:{R:{sph:-2,cyl:0,axis:0},L:{sph:-6,cyl:-1,axis:90}},...overrides};
  viewer._rebuildGeometry();
  return viewer.getThicknessMetrics();
}

test('ported viewer calculates each eye separately from the same original optics model',()=>{
  const value=metrics();
  expect(value.valid).toBe(true);expect(value.productionVerified).toBe(false);
  expect(value.eyes.L.maxMm).toBeGreaterThan(value.eyes.R.maxMm);
  expect(value.opticalProfiles.R.resolved.principalPowersD).toEqual([-2,-2]);
  expect(value.opticalProfiles.L.resolved.principalPowersD).toEqual([-6,-7]);
  expect(value.pair.maxMm).toBe(Math.max(value.eyes.R.maxMm,value.eyes.L.maxMm));
});

test('a higher index produces thinner minus lenses and plano respects the minimum thickness',()=>{
  expect(metrics({index:1.67}).pair.maxMm).toBeLessThan(metrics({index:1.50}).pair.maxMm);
  const plano=metrics({prescriptions:{R:{sph:0,cyl:0,axis:0},L:{sph:0,cyl:0,axis:0}}});
  expect(plano.valid).toBe(true);expect(plano.pair.centerMinMm).toBeGreaterThanOrEqual(1.5);expect(plano.pair.maxMm).toBeLessThan(1.55);
});

test('plus cylinder transposition preserves the optical surface',()=>{
  const options={index:1.60,contour:[[-26,-19],[26,-19],[26,19],[-26,19]],opticalCenter:{x:0,y:0},profile:{}};
  const plus=Optics.create({...options,sph:-3,cyl:1,axis:90});
  const minus=Optics.create({...options,sph:-2,cyl:-1,axis:0});
  expect(plus.valid).toBe(true);expect(minus.valid).toBe(true);
  expect(plus.metrics.maxMm).toBeCloseTo(minus.metrics.maxMm,8);
});

test('each eye uses its own traced frame aperture rather than mirroring one generic outline',()=>{
  const viewer=Object.create(LensViewer.prototype);
  const shapePointsByEye={R:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],L:[[-.5,0],[0,-.5],[.5,0],[0,.5]]};
  viewer.options={widthMm:52,heightMm:38,index:1.67,pairMode:true,contourMode:'vector',shapePointsByEye,prescriptions:{R:{sph:-2,cyl:0,axis:0},L:{sph:-2,cyl:0,axis:0}}};
  viewer._rebuildGeometry();
  expect(viewer.getThicknessMetrics().valid).toBe(true);
  expect(viewer.mesh.contour).not.toEqual(viewer.leftMesh.contour);
  expect(viewer.getThicknessMetrics().eyes.R.maxMm).not.toBeCloseTo(viewer.getThicknessMetrics().eyes.L.maxMm,2);
});
