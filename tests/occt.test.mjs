/** End-to-end test proving real OpenCascade WASM (`occt-import-js`) B-rep STEP parsing -> Starfire .cnc. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { detectCadFormat, importCadFileAsync } from '../src/engine/cad-import.mjs';
import { defaultMachine } from '../src/engine/defaults.mjs';
import { createPlan, emitSafeGcode } from '../src/engine/plan.mjs';
import { buildPlayback } from '../src/engine/playback.mjs';

/** Minimal valid ISO-10303-21 AP214 STEP solid box (200 x 60 x 40 mm tube envelope). */
const REAL_STEP_BOX = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('TubeCAM OCCT Test Solid'),'2;1');
FILE_NAME('tube_60x40x200.step','2026-12-29T00:00:00',('TubeCAM'),(''),'','','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));
ENDSEC;
DATA;
#10=APPLICATION_CONTEXT('core data for automotive mechanical design processes');
#11=APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#10);
#12=PRODUCT_CONTEXT('',#10,'mechanical');
#13=PRODUCT('TUBE6040','Tube60x40x200','',(#12));
#14=PRODUCT_DEFINITION_FORMATION('','',#13);
#15=PRODUCT_DEFINITION_CONTEXT('part definition',#10,'design');
#16=PRODUCT_DEFINITION('design','',#14,#15);
#17=PRODUCT_DEFINITION_SHAPE('','',#16);
#20=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));
#21=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));
#22=(NAMED_UNIT(*)SOLID_ANGLE_UNIT()SI_UNIT($,.STERADIAN.));
#23=UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-06),#20,'distance_accuracy_value','confusion accuracy');
#24=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#23))GLOBAL_UNIT_ASSIGNED_CONTEXT((#20,#21,#22))REPRESENTATION_CONTEXT('Context #1','3D Context'));
#30=CARTESIAN_POINT('',(0.,0.,0.));
#31=DIRECTION('',(0.,0.,1.));
#32=DIRECTION('',(1.,0.,0.));
#33=AXIS2_PLACEMENT_3D('',#30,#31,#32);
#34=SHAPE_REPRESENTATION('box',(#33,#40),#24);
#35=SHAPE_DEFINITION_REPRESENTATION(#17,#34);
#40=MANIFOLD_SOLID_BREP('Tube60x40x200',#50);
#50=CLOSED_SHELL('',(#101,#102,#103,#104,#105,#106));
#60=CARTESIAN_POINT('',(0.,0.,0.));
#61=CARTESIAN_POINT('',(200.,0.,0.));
#62=CARTESIAN_POINT('',(200.,60.,0.));
#63=CARTESIAN_POINT('',(0.,60.,0.));
#64=CARTESIAN_POINT('',(0.,0.,40.));
#65=CARTESIAN_POINT('',(200.,0.,40.));
#66=CARTESIAN_POINT('',(200.,60.,40.));
#67=CARTESIAN_POINT('',(0.,60.,40.));
#70=VERTEX_POINT('',#60);#71=VERTEX_POINT('',#61);#72=VERTEX_POINT('',#62);#73=VERTEX_POINT('',#63);
#74=VERTEX_POINT('',#64);#75=VERTEX_POINT('',#65);#76=VERTEX_POINT('',#66);#77=VERTEX_POINT('',#67);
#80=DIRECTION('',(1.,0.,0.));#81=DIRECTION('',(-1.,0.,0.));
#82=DIRECTION('',(0.,1.,0.));#83=DIRECTION('',(0.,-1.,0.));
#84=DIRECTION('',(0.,0.,1.));#85=DIRECTION('',(0.,0.,-1.));
#90=VECTOR('',#80,1.);#91=VECTOR('',#82,1.);#92=VECTOR('',#84,1.);
#200=LINE('',#60,#90);#201=LINE('',#61,#91);#202=LINE('',#63,#90);#203=LINE('',#60,#91);
#204=LINE('',#64,#90);#205=LINE('',#65,#91);#206=LINE('',#67,#90);#207=LINE('',#64,#91);
#208=LINE('',#60,#92);#209=LINE('',#61,#92);#210=LINE('',#62,#92);#211=LINE('',#63,#92);
#300=EDGE_CURVE('',#70,#71,#200,.T.);#301=EDGE_CURVE('',#71,#72,#201,.T.);
#302=EDGE_CURVE('',#73,#72,#202,.T.);#303=EDGE_CURVE('',#70,#73,#203,.T.);
#304=EDGE_CURVE('',#74,#75,#204,.T.);#305=EDGE_CURVE('',#75,#76,#205,.T.);
#306=EDGE_CURVE('',#77,#76,#206,.T.);#307=EDGE_CURVE('',#74,#77,#207,.T.);
#308=EDGE_CURVE('',#70,#74,#208,.T.);#309=EDGE_CURVE('',#71,#75,#209,.T.);
#310=EDGE_CURVE('',#72,#76,#210,.T.);#311=EDGE_CURVE('',#73,#77,#211,.T.);
#401=AXIS2_PLACEMENT_3D('',#60,#85,#80);#402=AXIS2_PLACEMENT_3D('',#64,#84,#80);
#403=AXIS2_PLACEMENT_3D('',#60,#83,#80);#404=AXIS2_PLACEMENT_3D('',#63,#82,#80);
#405=AXIS2_PLACEMENT_3D('',#60,#81,#82);#406=AXIS2_PLACEMENT_3D('',#61,#80,#82);
#501=PLANE('',#401);#502=PLANE('',#402);#503=PLANE('',#403);
#504=PLANE('',#404);#505=PLANE('',#405);#506=PLANE('',#406);
#601=EDGE_LOOP('',(#700,#701,#702,#703));
#602=EDGE_LOOP('',(#704,#705,#706,#707));
#603=EDGE_LOOP('',(#708,#709,#710,#711));
#604=EDGE_LOOP('',(#712,#713,#714,#715));
#605=EDGE_LOOP('',(#716,#717,#718,#719));
#606=EDGE_LOOP('',(#720,#721,#722,#723));
#700=ORIENTED_EDGE('',*,*,#300,.F.);#701=ORIENTED_EDGE('',*,*,#303,.T.);#702=ORIENTED_EDGE('',*,*,#302,.T.);#703=ORIENTED_EDGE('',*,*,#301,.F.);
#704=ORIENTED_EDGE('',*,*,#304,.T.);#705=ORIENTED_EDGE('',*,*,#305,.T.);#706=ORIENTED_EDGE('',*,*,#306,.F.);#707=ORIENTED_EDGE('',*,*,#307,.F.);
#708=ORIENTED_EDGE('',*,*,#300,.T.);#709=ORIENTED_EDGE('',*,*,#309,.T.);#710=ORIENTED_EDGE('',*,*,#304,.F.);#711=ORIENTED_EDGE('',*,*,#308,.F.);
#712=ORIENTED_EDGE('',*,*,#302,.F.);#713=ORIENTED_EDGE('',*,*,#311,.T.);#714=ORIENTED_EDGE('',*,*,#306,.T.);#715=ORIENTED_EDGE('',*,*,#310,.F.);
#716=ORIENTED_EDGE('',*,*,#303,.F.);#717=ORIENTED_EDGE('',*,*,#308,.T.);#718=ORIENTED_EDGE('',*,*,#307,.T.);#719=ORIENTED_EDGE('',*,*,#311,.F.);
#720=ORIENTED_EDGE('',*,*,#301,.T.);#721=ORIENTED_EDGE('',*,*,#310,.T.);#722=ORIENTED_EDGE('',*,*,#305,.F.);#723=ORIENTED_EDGE('',*,*,#309,.F.);
#801=FACE_OUTER_BOUND('',#601,.T.);#802=FACE_OUTER_BOUND('',#602,.T.);#803=FACE_OUTER_BOUND('',#603,.T.);
#804=FACE_OUTER_BOUND('',#604,.T.);#805=FACE_OUTER_BOUND('',#605,.T.);#806=FACE_OUTER_BOUND('',#606,.T.);
#101=ADVANCED_FACE('',(#801),#501,.T.);#102=ADVANCED_FACE('',(#802),#502,.T.);#103=ADVANCED_FACE('',(#803),#503,.T.);
#104=ADVANCED_FACE('',(#804),#504,.T.);#105=ADVANCED_FACE('',(#805),#505,.T.);#106=ADVANCED_FACE('',(#806),#506,.T.);
ENDSEC;
END-ISO-10303-21;`;

test('Real OpenCascade WASM (occt-import-js) parses STEP B-rep solid -> TubeCAM -> Starfire .cnc -> closed-loop playback', async () => {
  const bytes = new TextEncoder().encode(REAL_STEP_BOX);
  const res = await importCadFileAsync('tube_60x40x200.step', bytes);

  assert.equal(res.ok, true, res.error);
  assert.equal(res.kernel, 'occt', `Expected real OCCT kernel, got ${res.kernel}`);
  assert.ok(res.totalBrepFaces >= 6, `Expected >= 6 B-rep faces, got ${res.totalBrepFaces}`);
  assert.ok(res.totalTriangles >= 12, `Expected >= 12 triangulated faces, got ${res.totalTriangles}`);
  assert.equal(res.job.tube.shape, 'rect');
  assert.ok(Math.abs(res.job.tube.length - 200) < 0.2, `length=${res.job.tube.length}`);
  assert.ok(Math.abs(res.job.tube.width - 60) < 0.2, `width=${res.job.tube.width}`);
  assert.ok(Math.abs(res.job.tube.height - 40) < 0.2, `height=${res.job.tube.height}`);

  // Round-trip straight through Starfire 5-axis post-processor + closed-loop playback!
  const plan = createPlan(res.job, defaultMachine());
  const out = emitSafeGcode(plan);
  assert.equal(out.extension, 'cnc');
  assert.equal(out.validation.ok, true);
  const pb = buildPlayback(plan, out);
  assert.equal(pb.collisions.length, 0);
  assert.ok(pb.frames.length > 10);
});

test('detectCadFormat recognizes .solidprt, .sldprt, .sldasm, and .brep extensions honestly', async () => {
  assert.equal(detectCadFormat('bracket.solidprt'), 'solidworks');
  assert.equal(detectCadFormat('frame.SLDPRT'), 'solidworks');
  assert.equal(detectCadFormat('assy.sldasm'), 'solidworks');
  assert.equal(detectCadFormat('pipe.brep'), 'brep');
  const res = await importCadFileAsync('bracket.solidprt', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]));
  assert.equal(res.ok, false);
  assert.equal(res.format, 'solidworks');
  assert.match(res.error, /STEP AP214\/AP242/);
});
