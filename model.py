"""Builds every model for the frog game in Blender (bpy), exports a GLB and renders preview shots."""
import bpy, bmesh, math, json, sys, os
from math import sin, cos, pi, radians, atan2, sqrt
from mathutils import Vector, Matrix, Euler, noise
from mathutils.bvhtree import BVHTree

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
RENDER = "--no-render" not in sys.argv

# ---------- colour helpers (sRGB in, linear vertex colours out) ----------
def lin1(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def H(h):
    if not isinstance(h, str): return tuple(h)
    h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
def mix(a, b, t):
    t = max(0.0, min(1.0, t)); a = H(a); b = H(b)
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(3))
def L(c): c = H(c); return (lin1(c[0]), lin1(c[1]), lin1(c[2]), 1.0)
def sstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))); return t * t * (3 - 2 * t)

# ---------- scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def make_mat(name, rough=0.55, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    at = nt.nodes.new("ShaderNodeVertexColor"); at.layer_name = "Col"
    nt.links.new(at.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Alpha"].default_value = alpha
    return m
MAT = make_mat("vcol")
MAT_WING = make_mat("wing", 0.2, 0.55)

def obj(name, me, parent=None, loc=(0, 0, 0), mat=None):
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    o.location = loc
    if parent: o.parent = parent
    if me is not None:
        me.materials.append(mat or MAT)
        ca = me.color_attributes.get("Col")
        if ca: me.color_attributes.active_color = ca; me.color_attributes.render_color_index = list(me.color_attributes).index(ca)
    return o

def modify(me, mods):
    """Run a modifier stack over a mesh and return the applied result."""
    o = bpy.data.objects.new("tmp", me); scene.collection.objects.link(o)
    extra = []
    for kind, props in mods:
        m = o.modifiers.new(kind, kind)
        for k, v in props.items():
            if k == 'object':
                c = bpy.data.objects.new("tmpc", v); scene.collection.objects.link(c); extra.append(c); v = c
            setattr(m, k, v)
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    out = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    for x in [o] + extra: bpy.data.objects.remove(x)
    return out

def stiff_rad(s): return 1.0 / sqrt(1 - (0.6 / s) ** (1 / 3))

def metablob(name, elems, res=0.045, decim=None, smooth=2):
    """elems: (centre, semi_axes, [rot_euler], [stiffness]) fused into one organic mesh."""
    mb = bpy.data.metaballs.new(name + "MB"); mb.resolution = res; mb.render_resolution = res; mb.threshold = 0.6
    for e in elems:
        co, sz = e[0], e[1]
        rot = e[2] if len(e) > 2 else (0, 0, 0); s = e[3] if len(e) > 3 else 4.0
        if not isinstance(sz, (tuple, list)): sz = (sz, sz, sz)
        el = mb.elements.new(); el.type = 'ELLIPSOID'; el.co = co
        el.stiffness = s; el.radius = stiff_rad(s)
        el.size_x, el.size_y, el.size_z = sz
        el.rotation = Euler(rot).to_quaternion()
    o = bpy.data.objects.new(name + "MB", mb); scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bpy.data.objects.remove(o); bpy.data.metaballs.remove(mb)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=res * 0.2)
    for _ in range(smooth):
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(me); bm.free()
    if decim: me = modify(me, [('DECIMATE', dict(ratio=decim))])
    return me

def newfaces(bm, n0):
    """Faces created since the snapshot n0 (bmesh reuses freed slots, so order is not creation order)."""
    if isinstance(n0, int): return list(bm.faces)
    return [f for f in bm.faces if f not in n0]

class B:
    """Small bmesh builder that paints vertex colours as parts are added."""
    def __init__(s):
        s.bm = bmesh.new(); s.col = s.bm.loops.layers.float_color.new("Col")
    def _paint(s, n0, color, recalc=False):
        s.bm.faces.ensure_lookup_table()
        faces = newfaces(s.bm, n0)
        if recalc: bmesh.ops.recalc_face_normals(s.bm, faces=faces)
        if color is None: return faces
        s.bm.normal_update()
        for f in faces:
            for l in f.loops:
                c = color(l.vert.co, l.vert.normal) if callable(color) else color
                l[s.col] = L(c)
        return faces
    def _M(s, c, scale, rot):
        if not isinstance(scale, (tuple, list)): scale = (scale,) * 3
        return Matrix.Translation(c) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1))
    def sphere(s, c, r, color, scale=1, rot=(0, 0, 0), u=16, v=10):
        n0 = set(s.bm.faces)
        bmesh.ops.create_uvsphere(s.bm, u_segments=u, v_segments=v, radius=r, matrix=s._M(c, scale, rot))
        return s._paint(n0, color)
    def cone(s, c, r1, r2, h, color, scale=1, rot=(0, 0, 0), seg=16, cap=True):
        n0 = set(s.bm.faces)
        bmesh.ops.create_cone(s.bm, cap_ends=cap, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h,
                              matrix=s._M(c, scale, rot))
        return s._paint(n0, color)
    def box(s, c, size, color, rot=(0, 0, 0)):
        n0 = set(s.bm.faces)
        bmesh.ops.create_cube(s.bm, size=1, matrix=s._M(c, size, rot))
        return s._paint(n0, color)
    def tube(s, pts, radius, color, seg=6, taper=True):
        n0 = set(s.bm.faces); pts = [Vector(p) for p in pts]; rings = []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            n1 = t.cross(up).normalized(); n2 = t.cross(n1)
            u = i / (len(pts) - 1)
            r = radius(u) if callable(radius) else (radius * max(0.35, sin(pi * u) ** 0.5) if taper else radius)
            rings.append([s.bm.verts.new(p + r * (cos(a) * n1 + sin(a) * n2))
                          for a in [2 * pi * k / seg for k in range(seg)]])
        for a, b in zip(rings, rings[1:]):
            for k in range(seg): s.bm.faces.new((a[k], b[k], b[(k + 1) % seg], a[(k + 1) % seg]))
        s.bm.faces.new(rings[0]); s.bm.faces.new(rings[-1])
        return s._paint(n0, color, recalc=True)
    def add_mesh(s, me, color=None, shift=(0, 0, 0)):
        n0 = set(s.bm.faces); nv = set(s.bm.verts)
        s.bm.from_mesh(me)
        if any(shift):
            s.bm.verts.ensure_lookup_table()
            for v in [v for v in s.bm.verts if v not in nv]: v.co += Vector(shift)
        return s._paint(n0, color)
    def mesh(s, name, origin=(0, 0, 0), angle=42):
        bm = s.bm
        if any(origin): bmesh.ops.translate(bm, verts=bm.verts, vec=-Vector(origin))
        bm.normal_update()
        for f in bm.faces: f.smooth = True
        for e in bm.edges:
            e.smooth = len(e.link_faces) != 2 or e.calc_face_angle(0) < radians(angle)
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        return me

def bvh_of(me):
    bm = bmesh.new(); bm.from_mesh(me); t = BVHTree.FromBMesh(bm); return t, bm

# =====================================================================
# FROG  (faces -Y, sits on z=0)
# =====================================================================
frog = obj("frog", None)

body_me = metablob("frogbody", [
    ((0, 0.12, 0.37), (0.50, 0.56, 0.37)),          # torso
    ((0, -0.26, 0.50), (0.45, 0.38, 0.30)),         # head
    ((0.25, -0.28, 0.75), 0.165), ((-0.25, -0.28, 0.75), 0.165),  # eye bumps
    ((0, -0.20, 0.27), (0.40, 0.36, 0.24)),         # chin / belly
], res=0.04, decim=0.45)
tree, _keep = bvh_of(body_me)

def surf_front(phi_deg, z, axis_y=-0.2):
    """Point on the face: ray from outside towards the head's vertical axis."""
    d = Vector((sin(radians(phi_deg)), -cos(radians(phi_deg)), 0))
    o = Vector((0, axis_y, z)) + d * 3
    hit, nrm, _, _ = tree.ray_cast(o, -d)
    return hit, nrm
def surf_top(x, y):
    hit, nrm, _, _ = tree.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1)))
    return hit

spots = [(surf_top(x, y), r) for x, y, r in
         [(0.2, 0.32, 0.11), (-0.24, 0.18, 0.09), (0.03, 0.5, 0.1), (-0.2, 0.55, 0.07), (0.36, 0.08, 0.06),
          (-0.02, 0.08, 0.075), (0.0, -0.22, 0.06)]]
blush = [surf_front(a, 0.50)[0] for a in (-52, 52)]

def body_col(p, n):
    c = mix('#74d354', '#5bbd45', sstep(0.3, 0.85, p.z))
    for sp, r in spots:
        c = mix(c, '#3f9c3a', sstep(r * 1.15, r * 0.8, (p - sp).length))
    belly = sstep(0.47, 0.38, p.z + 0.5 * max(0.0, p.y + 0.1))
    c = mix(c, '#f7f2c6', belly)
    for bp in blush:
        c = mix(c, '#ff9aa2', sstep(0.12, 0.05, (p - bp).length) * 0.85)
    return c

# -- closed-mouth body: smile line + nostrils laid on the surface
b = B(); b.add_mesh(body_me, body_col)
smile = []
for i in range(25):
    a = -74 + 148 * i / 24
    z = 0.43 + 0.085 * (a / 74) ** 2 + 0.03 * (abs(a) / 74) ** 6
    hit, nrm = surf_front(a, z)
    smile.append(hit - nrm * 0.004)
b.tube(smile, 0.016, '#2d5a27')
for a in (-11, 11):
    hit, nrm = surf_front(a, 0.585)
    b.sphere(hit - nrm * 0.004, 0.02, '#2d5a27', scale=(1, 0.6, 0.8), u=8, v=6)
obj("frog_body", b.mesh("frog_body"), frog)

# -- open-mouth body: boolean cut, interior painted
cut_c = Vector((0, -0.56, 0.385)); cut_s = Vector((0.36, 0.27, 0.15)); cut_rot = Euler((radians(-8), 0, 0))
cb = B(); cb.sphere(cut_c, 1, '#000000', scale=tuple(cut_s), rot=tuple(cut_rot), u=32, v=16)
open_me = modify(body_me, [('BOOLEAN', dict(operation='DIFFERENCE', solver='EXACT', object=cb.mesh("cut")))])
cut_inv = (Matrix.Translation(cut_c) @ cut_rot.to_matrix().to_4x4() @ Matrix.Diagonal((*cut_s, 1))).inverted()
b = B(); faces = b.add_mesh(open_me, body_col)
for f in faces:
    fc = f.calc_center_median(); q = cut_inv @ fc
    if abs(q.length - 1) < 0.03 and f.normal.dot(cut_c - fc) > 0.02:
        depth = sstep(-0.62, -0.2, f.calc_center_median().y)
        for l in f.loops: l[b.col] = L(mix('#b8324a', '#5e1524', depth))
b.sphere((0, -0.47, 0.285), 1, '#ff7f9c', scale=(0.2, 0.2, 0.055), u=14, v=8)   # tongue resting in the mouth
for a in (-11, 11):
    hit, nrm = surf_front(a, 0.585)
    b.sphere(hit - nrm * 0.004, 0.02, '#2d5a27', scale=(1, 0.6, 0.8), u=8, v=6)
obj("frog_body_open", b.mesh("frog_body_open"), frog)

# -- eyes
for side, sx in (("L", -1), ("R", 1)):
    ec = Vector((0.25 * sx, -0.325, 0.775))
    b = B(); b.sphere(ec, 0.15, '#ffffff', u=20, v=12)
    obj("frog_eye" + side, b.mesh("eye" + side, origin=ec), frog, ec)
    b = B()
    b.sphere(ec + Vector((0, -0.118, 0)), 1, '#16161d', scale=(0.082, 0.045, 0.098), u=16, v=10)
    b.sphere(ec + Vector((-0.03, -0.152, 0.04)), 0.024, '#ffffff', scale=(1, 0.5, 1), u=8, v=6)
    obj("frog_pupil" + side, b.mesh("pupil" + side, origin=ec), frog, ec)
    b = B()
    for r in (45, -45):
        b.box(ec + Vector((0, -0.15, 0)), (0.2, 0.035, 0.05), '#16161d', rot=(0, radians(r), 0))
    obj("frog_xeye" + side, b.mesh("xeye" + side, origin=ec), frog, ec)

# -- limbs
def leg_col(p, n):
    c = mix('#74d354', '#5bbd45', sstep(0.05, 0.4, p.z))
    c = mix(c, '#3f9c3a', sstep(0.35, 0.9, sin(p.y * 17 + 1.0)) * sstep(0.12, 0.2, p.z) * 0.9)
    return c
def toe_col(base, toes, r):
    def f(p, n):
        c = base(p, n)
        for t in toes: c = mix(c, '#ffab3d', sstep(r * 1.5, r * 0.9, (p - Vector(t)).length))
        return c
    return f

for side, sx in (("L", -1), ("R", 1)):
    toes = [(sx * (0.62 + 0.11 * k), -0.50 + 0.035 * abs(k) + 0.03 * k * 0, 0.045) for k in (-1, 0, 1)]
    toes = [(sx * (0.66 + 0.12 * k), -0.47 + 0.05 * abs(k), 0.045) for k in (-1, 0, 1)]
    me = metablob("leg" + side, [
        ((0.50 * sx, 0.10, 0.23), (0.17, 0.35, 0.21), (0, 0, radians(8 * sx))),
        ((0.57 * sx, -0.16, 0.27), 0.15),
        ((0.63 * sx, -0.22, 0.05), (0.12, 0.26, 0.05), (0, 0, radians(14 * sx))),
    ] + [(t, 0.062) for t in toes], res=0.035, decim=0.4)
    hip = (0.42 * sx, 0.28, 0.25)
    b = B(); b.add_mesh(me, toe_col(leg_col, toes, 0.062))
    obj("frog_leg" + side, b.mesh("leg" + side, origin=hip), frog, hip)

    toes = [(sx * (0.37 + 0.075 * k), -0.61 + 0.03 * abs(k), 0.035) for k in (-1, 0, 1)]
    me = metablob("arm" + side, [
        ((0.335 * sx, -0.41, 0.15), (0.07, 0.07, 0.15), (radians(-18), radians(-8 * sx), 0)),
        ((0.37 * sx, -0.52, 0.04), (0.085, 0.1, 0.04)),
    ] + [(t, 0.045) for t in toes], res=0.03, decim=0.4)
    sh = (0.31 * sx, -0.36, 0.26)
    b = B(); b.add_mesh(me, toe_col(lambda p, n: mix('#74d354', '#f7f2c6', sstep(0.3, 0.1, p.z) * 0.3), toes, 0.045))
    obj("frog_arm" + side, b.mesh("arm" + side, origin=sh), frog, sh)

# -- tongue: unit-length shaft along -Y plus a sticky tip, scaled in the game
mouth = (0, -0.52, 0.40)
b = B(); b.cone((0, -0.5, 0), 0.05, 0.04, 1.0, '#ff7f9c', rot=(radians(90), 0, 0), seg=10)
obj("frog_tongue", b.mesh("tongue"), frog, mouth)
b = B(); b.sphere((0, 0, 0), 0.085, '#ff5f86', scale=(1, 1, 0.8), u=12, v=8)
obj("frog_tongue_tip", b.mesh("tongue_tip"), frog, mouth)

# -- hats (origin at the base of the hat, parked on the head)
head_top = surf_top(0, -0.08)
hat_at = (0, -0.08, head_top.z - 0.02)

b = B()
def party_col(p, n):
    k = (atan2(p.y, p.x) / (2 * pi) + p.z * 2.2) * 5
    return '#ff4f79' if int(math.floor(k)) % 2 == 0 else '#ffd23f'
b.cone((0, 0, 0.19), 0.15, 0.012, 0.38, party_col, seg=40)
for i in range(10):
    a = 2 * pi * i / 10; b.sphere((0.15 * cos(a), 0.15 * sin(a), 0.02), 0.04, '#4fc3f7', u=8, v=6)
b.sphere((0, 0, 0.39), 0.055, '#4fc3f7', u=10, v=8)
obj("hat_party", b.mesh("hat_party"), frog, hat_at)

b = B()   # cowboy
bm = b.bm; n0 = set(bm.faces); nseg = 32; rings = []
for r in (0.17, 0.26, 0.36, 0.40):
    ring = []
    for i in range(nseg):
        a = 2 * pi * i / nseg; x = r * cos(a) * 1.15; y = r * sin(a)
        curl = 0.14 * (abs(cos(a)) ** 2) * sstep(0.17, 0.40, r) ** 1.5
        ring.append(bm.verts.new((x, y, 0.03 + curl)))
    rings.append(ring)
for a_, b_ in zip(rings, rings[1:]):
    for i in range(nseg): bm.faces.new((a_[i], b_[i], b_[(i + 1) % nseg], a_[(i + 1) % nseg]))
b._paint(n0, '#a8703a')
brim = modify(b.mesh("brim"), [('SOLIDIFY', dict(thickness=0.025, offset=0))])
b = B(); b.add_mesh(brim)
def crown_col(p, n): return '#3b2416' if p.z < 0.1 else mix('#a8703a', '#c08a4e', sstep(0.1, 0.3, p.z))
crown_me = metablob("cowcrown", [((0.0, 0.0, 0.10), (0.19, 0.16, 0.2)), ((0.09, 0, 0.2), (0.07, 0.13, 0.13)),
                                  ((-0.09, 0, 0.2), (0.07, 0.13, 0.13))], res=0.03, decim=0.5)
b.add_mesh(crown_me, crown_col)
b.sphere((0, -0.165, 0.07), 0.03, '#ffd23f', u=8, v=6)
obj("hat_cowboy", b.mesh("hat_cowboy"), frog, hat_at)

b = B()   # crown
bm = b.bm; n0 = set(bm.faces); nseg = 40; R = 0.17
def crown_h(i): return 0.10 + 0.12 * abs(sin(pi * i * 5 / nseg)) ** 1.6
lo = [bm.verts.new((R * cos(2 * pi * i / nseg), R * sin(2 * pi * i / nseg), 0.0)) for i in range(nseg)]
hi = [bm.verts.new((R * 1.12 * cos(2 * pi * i / nseg), R * 1.12 * sin(2 * pi * i / nseg), crown_h(i + nseg / 10)))
      for i in range(nseg)]
for i in range(nseg): bm.faces.new((lo[i], lo[(i + 1) % nseg], hi[(i + 1) % nseg], hi[i]))
b._paint(n0, lambda p, n: mix('#f2b705', '#ffe066', p.z / 0.22))
ring_me = modify(b.mesh("cr"), [('SOLIDIFY', dict(thickness=0.03, offset=0))])
b = B(); b.add_mesh(ring_me)
for k in range(5):
    a = 2 * pi * (k + 0.0) / 5 + 2 * pi / 20 * 0
    a = 2 * pi * k / 5 + pi / 10 * 0
    # points sit where |sin| peaks: i + nseg/10 = nseg/10 * (2m+1)  ->  i = nseg/5 * m
    b.sphere((R * 1.14 * cos(a), R * 1.14 * sin(a), 0.235), 0.03, '#ffe066', u=8, v=6)
    a2 = a + pi / 5
    b.sphere((R * 1.03 * cos(a2), R * 1.03 * sin(a2), 0.055), 0.028, '#e63946' if k % 2 else '#3a86ff', u=8, v=6)
b.cone((0, 0, 0.012), R * 1.04, R * 1.04, 0.035, '#f2b705', seg=40, cap=False)
obj("hat_crown", b.mesh("hat_crown", angle=30), frog, hat_at)

b = B()   # propeller beanie
seg_cols = ['#e63946', '#ffd23f', '#3a86ff', '#2ec4b6', '#ff7f11', '#b5179e']
def beanie_col(p, n):
    if p.z < 0.035: return '#f1faee'
    return seg_cols[int((atan2(p.y, p.x) + pi) / (2 * pi) * 6) % 6]
faces = b.sphere((0, 0, 0), 0.2, None, scale=(1, 1, 0.8), u=36, v=14)
bmesh.ops.bisect_plane(b.bm, geom=b.bm.verts[:] + b.bm.edges[:] + b.bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, -1),
                       clear_outer=True)
b._paint(0, beanie_col)
for f in b.bm.faces:   # crisp segment colours: paint per face
    c = f.calc_center_median(); col = L(beanie_col(c, None))
    for l in f.loops: l[b.col] = col
b.cone((0, 0, 0.19), 0.012, 0.012, 0.09, '#555b6e', seg=8)
b.sphere((0, 0, 0.245), 0.022, '#ffd23f', u=8, v=6)
obj("hat_propeller", b.mesh("hat_propeller"), frog, hat_at)
b = B()
for sgn in (1, -1):
    b.sphere((0.11 * sgn, 0, 0), 1, '#e63946' if sgn > 0 else '#3a86ff', scale=(0.11, 0.035, 0.008),
             rot=(radians(18 * sgn), 0, 0), u=12, v=6)
prop_at = (hat_at[0], hat_at[1], hat_at[2] + 0.235)
obj("hat_propeller_blades", b.mesh("hat_blades"), frog, prop_at)

# =====================================================================
# PLATFORMS (origin = landing centre at water level z=0)
# =====================================================================
def pad_surface():
    b = B(); bm = b.bm
    notch = 0.2; nseg = 56; radii = [0.3, 0.55, 0.78, 0.93, 1.0]
    def zp(r): return 0.05 + 0.03 * r * r + (0.03 if r > 0.97 else 0)
    c = bm.verts.new((0, 0, zp(0))); rings = []
    for r in radii:
        ring = []
        for i in range(nseg + 1):
            th = notch + (2 * pi - 2 * notch) * i / nseg
            rr = r * (1 + 0.03 * sin(5 * th) * r)
            ring.append(bm.verts.new((rr * cos(th), rr * sin(th), zp(r) + 0.012 * sin(3 * th + 1) * r)))
        rings.append(ring)
    for i in range(nseg): bm.faces.new((c, rings[0][i], rings[0][i + 1]))
    for a_, b_ in zip(rings, rings[1:]):
        for i in range(nseg): bm.faces.new((a_[i], b_[i], b_[i + 1], a_[i + 1]))
    def col(p, n):
        r = sqrt(p.x * p.x + p.y * p.y); th = atan2(p.y, p.x) % (2 * pi)
        k = (th - notch) / (2 * pi - 2 * notch) * 8
        c_ = mix('#3fa74f', '#5cc468', r)
        if r > 0.05 and abs(k - round(k)) < 0.02: c_ = mix(c_, '#9be08a', 0.8)
        if r > 0.96: c_ = H('#2c8a3c')
        return c_
    b._paint(0, col)
    return modify(b.mesh("padsurf"), [('SOLIDIFY', dict(thickness=0.05, offset=-1))])

b = B(); b.add_mesh(pad_surface())
obj("pad_lily", b.mesh("pad_lily"))

def petal(b, base, yaw, pitch, Lp, W, c0, c1):
    bm = b.bm; n0 = set(bm.faces); nu, nv = 6, 4; grid = []
    Rz = Matrix.Rotation(yaw, 4, 'Z')
    for iu in range(nu + 1):
        u = iu / nu; w = W * sin(pi * min(1.0, u * 0.86 + 0.14)) ** 0.8
        row = []
        for iv in range(nv + 1):
            v = iv / nv * 2 - 1
            along = Lp * u; cup = 0.35 * W * v * v + 0.22 * Lp * u * u
            p = Vector((along * cos(pitch) - cup * sin(pitch), w * v, along * sin(pitch) + cup * cos(pitch)))
            row.append(bm.verts.new(Rz @ p + Vector(base)))
        grid.append(row)
    for iu in range(nu):
        for iv in range(nv):
            bm.faces.new((grid[iu][iv], grid[iu + 1][iv], grid[iu + 1][iv + 1], grid[iu][iv + 1]))
    bmesh.ops.remove_doubles(bm, verts=[v for r in grid for v in r], dist=0.0005)
    fb = Vector(base)
    b._paint(n0, lambda p, n: mix(c0, c1, (p - fb).length / Lp))

fl = B(); fbase = (0, 0, 0)
for k in range(8): petal(fl, fbase, 2 * pi * k / 8, radians(18), 0.36, 0.11, '#fff0f5', '#ff6fae')
for k in range(7): petal(fl, fbase, 2 * pi * (k + 0.5) / 7, radians(48), 0.30, 0.10, '#ffe3ee', '#ff8cc0')
for k in range(5): petal(fl, fbase, 2 * pi * (k + 0.2) / 5, radians(72), 0.24, 0.085, '#ffd9e8', '#ffa3cd')
flower_me = modify(fl.mesh("flower"), [('SOLIDIFY', dict(thickness=0.012, offset=0))])
b = B(); b.add_mesh(pad_surface()); b.add_mesh(flower_me, shift=(-0.66, 0.1, 0.09))
b.sphere((-0.66, 0.1, 0.14), 0.07, '#ffd23f', scale=(1, 1, 0.8), u=10, v=8)
obj("pad_lotus", b.mesh("pad_lotus"))

# -- log (long axis along X)
b = B(); bm = b.bm; nx, ns = 10, 18; Rl, half = 0.42, 1.15; zc = 0.04
def log_r(ix, a):
    x = -half + 2 * half * ix / nx
    return Rl * (1 + 0.06 * noise.noise(Vector((x * 1.3, cos(a) * 1.5, sin(a) * 1.5))) + 0.03 * sin(a * 3 + x * 2))
rings = []
for ix in range(nx + 1):
    x = -half + 2 * half * ix / nx
    rings.append([bm.verts.new((x, log_r(ix, 2 * pi * k / ns) * cos(2 * pi * k / ns), zc + log_r(ix, 2 * pi * k / ns) * sin(2 * pi * k / ns))) for k in range(ns)])
for a_, b_ in zip(rings, rings[1:]):
    for k in range(ns): bm.faces.new((a_[k], a_[(k + 1) % ns], b_[(k + 1) % ns], b_[k]))
def bark(p, n):
    a = atan2(p.z - zc, p.y)
    t = 0.5 + 0.5 * noise.noise(Vector((p.x * 0.8, a * 4, 0.3)))
    return mix('#6e4a2c', '#8f6238', t)
b._paint(0, bark, recalc=True)
for end, ring in ((-1, rings[0]), (1, rings[-1])):
    n0 = set(bm.faces); prev = ring; x = end * half
    for j, f_ in enumerate((0.86, 0.84, 0.6, 0.58, 0.32, 0.30)):
        cur = [bm.verts.new((x + end * 0.012 * (j > 0), (v.co.y) * f_, zc + (v.co.z - zc) * f_)) for v in ring]
        for k in range(ns): bm.faces.new((prev[k], prev[(k + 1) % ns], cur[(k + 1) % ns], cur[k]))
        prev = cur
    bm.faces.new(prev)
    def endcol(p, n):
        r = sqrt(p.y ** 2 + (p.z - zc) ** 2) / Rl
        if r > 0.85: return '#6e4a2c'
        return '#b98a52' if (0.585 < r < 0.86 * 0.99 and r > 0.83) or 0.575 < r < 0.61 or 0.295 < r < 0.33 else '#e2bd84'
    b._paint(n0, endcol, recalc=True)
    for f in newfaces(bm, n0):
        cc = f.calc_center_median(); r = sqrt(cc.y ** 2 + (cc.z - zc) ** 2) / Rl
        col = '#6e4a2c' if r > 0.84 else ('#b98a52' if (0.58 < r < 0.74 and False) else None)
        ringband = any(abs(r - m) < 0.02 for m in (0.85, 0.59, 0.31))
        col = '#b98a52' if ringband else ('#6e4a2c' if r > 0.9 else '#e2bd84')
        for l in f.loops: l[b.col] = L(col)
# branch stub + mushroom
b.cone((0.55, -0.36, 0.28), 0.09, 0.07, 0.22, '#7c5532', rot=(radians(62), 0, 0), seg=10)
b.sphere((0.55, -0.455, 0.33), 0.068, '#e2bd84', scale=(1, 0.3, 1), rot=(radians(62 - 90), 0, 0), u=10, v=6)
mx, my = -0.8, -0.06; mz = zc + Rl * 0.86
b.cone((mx, my, mz + 0.07), 0.045, 0.035, 0.16, '#fff6e0', seg=10)
dots = [Vector((sin(t) * cos(p_), sin(t) * sin(p_), cos(t))) for t, p_ in
        [(0.2, 0), (0.9, 0.5), (0.95, 2.4), (0.85, 4.2), (1.0, 5.5), (0.5, 3.3), (0.55, 1.5)]]
mc = Vector((mx, my, mz + 0.13))
def cap_col(p, n):
    d = (p - mc); d = Vector((d.x, d.y, d.z / 0.75)).normalized()
    return '#ffffff' if any((d - q).length < 0.26 for q in dots) else '#e63946'
n0 = set(b.bm.faces); b.sphere(mc, 0.15, None, scale=(1, 1, 0.75), u=24, v=14)
geom = [f for f in newfaces(b.bm, n0)]
vs = {v for f in geom for v in f.verts}; es = {e for f in geom for e in f.edges}
bmesh.ops.bisect_plane(b.bm, geom=list(vs) + list(es) + geom, plane_co=mc, plane_no=(0, 0, -1), clear_outer=True)
b.bm.faces.ensure_lookup_table()
for f in newfaces(b.bm, n0):
    col = L(cap_col(f.calc_center_median(), None))
    for l in f.loops: l[b.col] = col
b.cone((mx, my, mc.z + 0.002), 0.148, 0.03, 0.004, '#fff6e0', seg=24)
obj("pad_log", b.mesh("pad_log"))

# -- turtle (head towards -Y)
b = B()
SH = (0.80, 0.92, 0.50); sz0 = 0.14
centers = [Vector((0.42 * (i + 0.5 * (j % 2)), 0.37 * j, 0)) for i in range(-4, 5) for j in range(-5, 6)]
def shell_col(p, n):
    ds = sorted((Vector((p.x, p.y, 0)) - c).length for c in centers)[:2]
    edge = ds[1] - ds[0]
    c = mix('#3f8f4c', '#93d67f', sstep(0.24, 0.02, ds[0]))
    c = mix(c, '#1f4f2c', sstep(0.11, 0.03, edge))
    if p.z < sz0 + 0.07: c = H('#c9a94a')
    return c
b.sphere((0, 0.05, sz0), 1, None, scale=SH, u=44, v=22)
bmesh.ops.bisect_plane(b.bm, geom=b.bm.verts[:] + b.bm.edges[:] + b.bm.faces[:], plane_co=(0, 0, sz0), plane_no=(0, 0, -1), clear_outer=True)
b._paint(0, shell_col)
n0 = set(b.bm.faces)
b.sphere((0, 0.05, sz0), 1, '#b8963c', scale=(0.88, 1.0, 0.09), u=32, v=8)       # shell rim
skin = '#9bd672'
head_me = metablob("thead", [((0, -1.08, 0.22), (0.24, 0.27, 0.22)), ((0, -0.85, 0.12), (0.15, 0.25, 0.13))], res=0.04, decim=0.5)
b.add_mesh(head_me, lambda p, n: mix(skin, '#ffb3b8', max(sstep(0.11, 0.05, (p - Vector((0.2, -1.2, 0.2))).length), sstep(0.11, 0.05, (p - Vector((-0.2, -1.2, 0.2))).length)) * 0.8))
for sx in (-1, 1):
    b.tube([(sx * (0.07 + 0.04 * t), -1.275 - 0.01 * sin(pi * t) + 0.03 * t * 0, 0.3 - 0.035 * sin(pi * t)) for t in [k / 6 for k in range(7)]], 0.013, '#23312a', seg=5)
    b.sphere((0.64 * sx, -0.62, 0.05), 1, skin, scale=(0.3, 0.2, 0.055), rot=(0, radians(-8 * sx), radians(-35 * sx)), u=14, v=8)
    b.sphere((0.62 * sx, 0.72, 0.05), 1, skin, scale=(0.24, 0.17, 0.05), rot=(0, radians(-8 * sx), radians(35 * sx)), u=14, v=8)
b.tube([(0.06 * (t * 2 - 1), -1.33 + 0.0, 0.16 - 0.02 * sin(pi * t)) for t in [k / 6 for k in range(7)]], 0.01, '#23312a', seg=5)
b.cone((0, 1.02, 0.08), 0.06, 0.005, 0.2, skin, rot=(radians(-80), 0, 0), seg=8)
obj("pad_turtle", b.mesh("pad_turtle"))

# -- rubber duck (head towards -Y, landing spot is its back)
duck_me = metablob("duck", [
    ((0, 0.0, 0.26), (0.62, 0.82, 0.40)),
    ((0, 0.72, 0.52), (0.26, 0.26, 0.2), (radians(35), 0, 0)),
    ((0, -0.62, 0.92), 0.37),
    ((0, -0.5, 0.55), (0.3, 0.3, 0.3)),
    ((0.52, 0.1, 0.38), (0.14, 0.42, 0.2)), ((-0.52, 0.1, 0.38), (0.14, 0.42, 0.2)),
], res=0.05, decim=0.4)
dtree, _k2 = bvh_of(duck_me)
b = B(); b.add_mesh(duck_me, lambda p, n: mix('#ffd93b', '#ffbe0b', sstep(0.35, -0.1, p.z)))
b.sphere((0, -0.98, 0.86), 1, '#ff8a1f', scale=(0.2, 0.2, 0.07), u=16, v=8)
b.sphere((0, -0.97, 0.82), 1, '#f27405', scale=(0.17, 0.17, 0.05), u=16, v=8)
for sx in (-1, 1):
    d = Vector((0.52 * sx, -0.8, 0.22)).normalized(); ec = Vector((0, -0.62, 0.92)) + d * 0.35
    b.sphere(ec, 0.07, '#16161d', u=12, v=8)
    b.sphere(ec + Vector((-0.01, -0.045, 0.03)), 0.024, '#ffffff', u=8, v=6)
obj("pad_duck", b.mesh("pad_duck"))
duck_top = dtree.ray_cast(Vector((0, 0.1, 3)), Vector((0, 0, -1)))[0].z

# -- hippo (snout towards -Y)
hip_me = metablob("hippo", [
    ((0, 0.15, 0.0), (0.85, 0.9, 0.42)),
    ((0, -0.72, 0.02), (0.72, 0.55, 0.38)),
    ((0.4, 0.3, 0.38), 0.2), ((-0.4, 0.3, 0.38), 0.2),
    ((0.64, 0.74, 0.38), (0.15, 0.1, 0.2)), ((-0.64, 0.74, 0.38), (0.15, 0.1, 0.2)),
    ((0.28, -0.98, 0.3), 0.15), ((-0.28, -0.98, 0.3), 0.15),
], res=0.055, decim=0.5)
htree, _k3 = bvh_of(hip_me)
b = B()
nos = [htree.ray_cast(Vector((0.28 * sx, -1.02, 3)), Vector((0, 0, -1)))[0] for sx in (-1, 1)]
def hip_col(p, n):
    c = mix('#a79bc4', '#8d82ad', sstep(0.2, -0.1, p.z))
    for sx in (-1, 1):
        c = mix(c, '#e9a6c1', sstep(0.12, 0.06, (p - Vector((0.64 * sx, 0.68, 0.42))).length))
    for q in nos: c = mix(c, '#4a3f68', sstep(0.075, 0.045, (p - q).length))
    return c
b.add_mesh(hip_me, None)
bmesh.ops.bisect_plane(b.bm, geom=b.bm.verts[:] + b.bm.edges[:] + b.bm.faces[:], plane_co=(0, 0, -0.12), plane_no=(0, 0, 1), clear_inner=True)
b._paint(0, hip_col)
for sx in (-1, 1):
    ec = Vector((0.4 * sx, 0.2, 0.5))
    b.sphere(ec, 0.15, '#ffffff', u=16, v=10)
    b.sphere(ec + Vector((0, -0.09, 0.085)), 0.07, '#16161d', u=10, v=8)
    n0 = set(b.bm.faces); b.sphere(ec, 0.158, '#8d82ad', u=16, v=10)     # heavy, unimpressed eyelid
    geom = newfaces(b.bm, n0); vs = {v for f in geom for v in f.verts}; es = {e for f in geom for e in f.edges}
    bmesh.ops.bisect_plane(b.bm, geom=list(vs) + list(es) + geom, plane_co=ec + Vector((0, 0, 0.075)), plane_no=(0, -0.45, -1), clear_outer=True)
obj("pad_hippo", b.mesh("pad_hippo"))
hippo_top = htree.ray_cast(Vector((0, -0.1, 3)), Vector((0, 0, -1)))[0].z

# =====================================================================
# SMALL STUFF
# =====================================================================
b = B()   # fly body
b.sphere((0, 0.02, 0), 1, '#2b2d42', scale=(0.07, 0.11, 0.07), u=12, v=8)
b.sphere((0, -0.09, 0.01), 0.058, '#3d405b', u=10, v=8)
for sx in (-1, 1): b.sphere((0.04 * sx, -0.125, 0.03), 0.034, '#e63946', u=8, v=6)
obj("fly_body", b.mesh("fly_body"))
for side, sx in (("L", -1), ("R", 1)):
    b = B(); b.sphere((0.1 * sx, 0.03, 0), 1, '#d7f3ff', scale=(0.1, 0.06, 0.004), rot=(0, 0, radians(-25 * sx)), u=12, v=6)
    obj("fly_wing" + side, b.mesh("fly_wing" + side), None, (0.02 * sx, 0.02, 0.06), mat=MAT_WING)

b = B()   # reeds
import random; random.seed(4)
for i, (x, y, hgt, lean) in enumerate([(0, 0, 2.1, 0.12), (0.16, 0.1, 1.6, -0.2), (-0.14, 0.08, 1.85, 0.3)]):
    pts = [(x + lean * (t ** 2), y + 0.05 * lean * t, hgt * t) for t in [k / 8 for k in range(9)]]
    b.tube(pts, lambda u: 0.028 - 0.012 * u, '#6aa84f', seg=6)
    top = Vector(pts[-1]); t0 = Vector(pts[-3])
    d = (top - t0).normalized()
    b.tube([t0 + d * (0.38 * k / 5) - d * 0.3 for k in range(6)], lambda u: 0.07 * max(0.5, sin(pi * u) ** 0.4), '#7a4a26', seg=8)
    b.tube([top + d * 0.05, top + d * 0.28], lambda u: 0.012, '#c9b458', seg=5)
for k in range(5):
    a = 2 * pi * k / 5 + 0.4; Lf = 1.0 + 0.25 * (k % 3); bm = b.bm; n0 = set(bm.faces); prev = None
    for j in range(7):
        t = j / 6; w = 0.05 * (1 - t) ** 0.7 + 0.002
        cx = (0.08 + 0.45 * t * t) * cos(a); cy = (0.08 + 0.45 * t * t) * sin(a); cz = Lf * t - 0.25 * t ** 3
        px, py = -sin(a) * w, cos(a) * w
        cur = (bm.verts.new((cx - px, cy - py, cz)), bm.verts.new((cx + px, cy + py, cz)))
        if prev: bm.faces.new((prev[0], prev[1], cur[1], cur[0]))
        prev = cur
    b._paint(n0, lambda p, n: mix('#3f8f3f', '#7cc45e', p.z / 1.2))
reed_me = b.mesh("reed")
reed_me = modify(reed_me, [('SOLIDIFY', dict(thickness=0.012, offset=0))])
obj("reed", reed_me)

b = B()   # rock (flat-shaded)
bmesh.ops.create_icosphere(b.bm, subdivisions=2, radius=1)
for v in b.bm.verts:
    v.co *= 1 + 0.22 * noise.noise(v.co * 1.7)
    v.co = Vector((v.co.x * 0.6, v.co.y * 0.5, v.co.z * 0.38 + 0.08))
b.bm.normal_update()
for f in b.bm.faces:
    col = L(mix(mix('#8d99ae', '#6c757d', 0.5 + 0.5 * noise.noise(f.calc_center_median() * 3)), '#6aa84f', sstep(0.75, 0.95, f.normal.z)))
    for l in f.loops: l[b.col] = col
obj("rock", b.mesh("rock", angle=1))

# =====================================================================
# ROUND TWO: more hats, creatures and props
# =====================================================================
def bisect_all(b, co, no):
    bmesh.ops.bisect_plane(b.bm, geom=b.bm.verts[:] + b.bm.edges[:] + b.bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
def paint_faces(b, faces, fn):
    for f in faces:
        col = L(fn(f.calc_center_median(), f.normal))
        for l in f.loops: l[b.col] = col

b = B()   # viking helmet
b.sphere((0, 0, 0), 0.2, None, scale=(1, 1, 0.9), u=28, v=14); bisect_all(b, (0, 0, 0), (0, 0, -1))
b._paint(0, lambda p, n: '#77828f' if (abs(p.x) < 0.022 or abs(p.y) < 0.022) else '#b4bec9')
b.cone((0, 0, 0.022), 0.207, 0.203, 0.05, '#d4a017', seg=28, cap=False)
b.sphere((0, 0, 0.18), 0.03, '#d4a017', u=8, v=6)
for sx in (-1, 1):
    pts = [(sx * (0.18 + 0.17 * sin(t * 1.5)), 0, 0.07 + 0.27 * t ** 1.4) for t in [k / 7 for k in range(8)]]
    b.tube(pts, lambda u: 0.058 * (1 - u) + 0.006, lambda p, n: mix('#f7eed6', '#c9b08a', (p.z - 0.07) / 0.27), seg=8)
    b.sphere((sx * 0.185, 0, 0.075), 0.068, '#d4a017', scale=(0.6, 1, 1), u=10, v=8)
obj("hat_viking", b.mesh("hat_viking"), frog, hat_at)

b = B()   # wizard hat
stars = [Vector((0.13 * cos(a) * (1 - z / 0.56), 0.13 * sin(a) * (1 - z / 0.56) + 0.0, z)) for a, z in
         [(4.6, 0.12), (5.6, 0.22), (3.7, 0.25), (4.9, 0.34), (0.6, 0.15), (2.2, 0.2), (1.3, 0.3)]]
def wiz_col(p, n):
    if p.z < 0.075: return '#ffd23f'
    q = Vector((p.x - 0.12 * (p.z / 0.52) ** 2.5, p.y, p.z))
    return '#ffd23f' if any((q - s_).length < 0.034 for s_ in stars) else mix('#5a3d8a', '#7b5bb5', p.z / 0.5)
pts = [(0.12 * t ** 2.5, 0, 0.03 + 0.5 * t) for t in [k / 12 for k in range(13)]]
b.tube(pts, lambda u: 0.165 * (1 - u) ** 0.9 + 0.008, wiz_col, seg=20)
b.cone((0, 0, 0.018), 0.31, 0.29, 0.03, '#5a3d8a', seg=32)
obj("hat_wizard", b.mesh("hat_wizard"), frog, hat_at)

b = B()   # traffic cone
b.box((0, 0, 0.014), (0.36, 0.36, 0.028), '#ff7a00')
zs = [0.028, 0.13, 0.19, 0.26, 0.31, 0.40]
rz = lambda z: 0.135 - (z - 0.028) / 0.372 * 0.1
for i in range(5):
    z0, z1 = zs[i], zs[i + 1]
    b.cone((0, 0, (z0 + z1) / 2), rz(z0), rz(z1), z1 - z0, '#ffffff' if i % 2 else '#ff7a00', seg=20, cap=(i == 4))
obj("hat_cone", b.mesh("hat_cone", angle=30), frog, hat_at)

b = B()   # pool float ring, worn around the waist
bm = b.bm; Rr, rr, nu, nv = 0.66, 0.15, 32, 10; grid = []
for iu in range(nu):
    a = 2 * pi * iu / nu
    grid.append([bm.verts.new(((Rr + rr * cos(2 * pi * iv / nv)) * cos(a), (Rr + rr * cos(2 * pi * iv / nv)) * sin(a) * 1.08, rr * sin(2 * pi * iv / nv))) for iv in range(nv)])
for iu in range(nu):
    for iv in range(nv):
        f = bm.faces.new((grid[iu][iv], grid[(iu + 1) % nu][iv], grid[(iu + 1) % nu][(iv + 1) % nv], grid[iu][(iv + 1) % nv]))
        col = L('#ff4d6d' if (iu // 4) % 2 == 0 else '#ffffff')
        for l in f.loops: l[b.col] = col
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
obj("frog_ring", b.mesh("frog_ring", angle=60), frog, (0, 0.06, 0.3))

b = B()   # golden fly
b.sphere((0, 0.02, 0), 1, '#ffc21a', scale=(0.07, 0.11, 0.07), u=12, v=8)
b.sphere((0, -0.09, 0.01), 0.058, '#ffe27a', u=10, v=8)
for sx in (-1, 1): b.sphere((0.04 * sx, -0.125, 0.03), 0.034, '#ffffff', u=8, v=6)
obj("flyg_body", b.mesh("flyg_body"))

# -- bouncy mushroom (landing spot = top of the cap)
b = B()
b.cone((0, 0, 0.22), 0.3, 0.22, 0.7, lambda p, n: mix('#f3dfb4', '#fff6e0', (p.z + 0.1) / 0.6), seg=18)
b.sphere((0, 0, 0.4), 1, '#ffe8b8', scale=(0.31, 0.31, 0.05), u=16, v=6)
capc = Vector((0, 0, 0.55)); n0 = set(b.bm.faces)
b.sphere(capc, 1, None, scale=(0.86, 0.86, 0.5), u=48, v=28)
geom = newfaces(b.bm, n0); vs = {v for f in geom for v in f.verts}; es = {e for f in geom for e in f.edges}
bmesh.ops.bisect_plane(b.bm, geom=list(vs) + list(es) + geom, plane_co=capc, plane_no=(0, 0, -1), clear_outer=True)
sdots = [Vector((sin(t) * cos(p_), sin(t) * sin(p_), cos(t))) for t, p_ in
         [(0.0, 0), (0.75, 0.3), (0.8, 1.5), (0.7, 2.7), (0.8, 3.9), (0.75, 5.1), (1.25, 0.9), (1.25, 2.1), (1.3, 3.3), (1.25, 4.5), (1.3, 5.7)]]
def scap(p, n):
    d = p - capc; d = Vector((d.x / 0.86, d.y / 0.86, d.z / 0.5)).normalized()
    return mix('#ff4d6d', '#ffffff', max(sstep(0.24, 0.17, (d - q).length) for q in sdots))
b._paint(n0, lambda p, n: scap(p, n))
b.cone((0, 0, 0.553), 0.855, 0.24, 0.012, '#ffe8b8', seg=32)
obj("pad_shroom", b.mesh("pad_shroom"))

# -- crocodile pretending to be a log (long axis X, head towards +X, upper jaw is a separate hinged part)
croc_me = metablob("croc", [
    ((0, 0, 0.04), (0.9, 0.42, 0.27)),
    ((-1.0, 0.03, 0.0), (0.55, 0.25, 0.18)),
    ((-1.6, 0.12, -0.02), (0.42, 0.13, 0.1)),
    ((1.25, 0, -0.03), (0.72, 0.27, 0.085)),
    ((0.45, 0.42, -0.02), (0.2, 0.15, 0.1)), ((0.45, -0.42, -0.02), (0.2, 0.15, 0.1)),
    ((-0.5, 0.42, -0.02), (0.2, 0.15, 0.1)), ((-0.5, -0.42, -0.02), (0.2, 0.15, 0.1)),
], res=0.05, decim=0.5)
ctree, _k4 = bvh_of(croc_me)
def croc_col(p, n):
    t = 0.5 + 0.5 * noise.noise(Vector((p.x * 2.2, p.y * 2.2, 0.7)))
    c = mix('#5f8a3a', '#7ba648', t)
    c = mix(c, '#d8e3a4', sstep(0.02, -0.08, p.z))
    if p.x > 0.8 and n.z > 0.45: c = mix(c, '#e8798c', sstep(0.8, 0.95, p.x))
    return c
b = B(); b.add_mesh(croc_me, None)
bmesh.ops.bisect_plane(b.bm, geom=b.bm.verts[:] + b.bm.edges[:] + b.bm.faces[:], plane_co=(0, 0, -0.12), plane_no=(0, 0, 1), clear_inner=True)
b._paint(0, croc_col)
for k in range(9):
    x = -1.35 + 0.24 * k
    for sy in ((-1, 1) if x > -0.8 else (0,)):
        hit = ctree.ray_cast(Vector((x, 0.15 * sy, 3)), Vector((0, 0, -1)))[0]
        if hit: b.sphere(hit, 0.06, '#3f6327', scale=(1.3, 0.9, 0.75), u=8, v=6)
for k in range(7):
    x = 0.95 + 0.15 * k; y = 0.23 - 0.1 * (k / 6) ** 1.5
    for sy in (-1, 1): b.cone((x, y * sy, 0.075), 0.03, 0.002, 0.09, '#ffffff', seg=6)
croc = obj("pad_croc", b.mesh("pad_croc"))
croc_top = ctree.ray_cast(Vector((0, 0, 3)), Vector((0, 0, -1)))[0].z
hinge = Vector((0.7, 0, 0.1))
jaw_me = metablob("crocjaw", [((1.32, 0, 0.14), (0.68, 0.285, 0.1)), ((0.86, 0.17, 0.24), 0.135), ((0.86, -0.17, 0.24), 0.135),
                              ((1.9, 0.09, 0.19), 0.075), ((1.9, -0.09, 0.19), 0.075)], res=0.045, decim=0.5)
def jaw_col(p, n):
    t = 0.5 + 0.5 * noise.noise(Vector((p.x * 2.2, p.y * 2.2, 0.7)))
    c = mix('#5f8a3a', '#7ba648', t)
    if n.z < -0.35: c = H('#e8798c')
    for sy in (-1, 1): c = mix(c, '#2e4a1d', sstep(0.035, 0.02, (p - Vector((1.93, 0.09 * sy, 0.262))).length))
    return c
b = B(); b.add_mesh(jaw_me, jaw_col)
for k in range(7):
    x = 1.02 + 0.15 * k; y = 0.245 - 0.1 * (k / 6) ** 1.5
    for sy in (-1, 1): b.cone((x, y * sy, 0.075), 0.03, 0.002, 0.09, '#ffffff', rot=(radians(180), 0, 0), seg=6)
for sy in (-1, 1):
    ec = Vector((0.88, 0.2 * sy, 0.335)); d = Vector((0.25, 0.55 * sy, 0.8)).normalized()
    b.sphere(ec, 0.085, '#ffe066', u=12, v=8)
    b.sphere(ec + d * 0.062, 0.034, '#16161d', scale=(1.5, 0.55, 0.7), u=8, v=6)
obj("pad_croc_jaw", b.mesh("pad_croc_jaw", origin=tuple(hinge)), croc, tuple(hinge))

# -- the fish that sometimes finishes the job (faces -Y, origin at body centre)
fish_me = metablob("fish", [((0, 0, 0), (0.46, 0.95, 0.56)), ((0, 0.9, 0), (0.2, 0.42, 0.28))], res=0.06, decim=0.45)
fc = Vector((0, -0.92, -0.02)); fs = Vector((0.37, 0.5, 0.42))
cb = B(); cb.sphere(fc, 1, '#000000', scale=tuple(fs), u=28, v=14)
fish_open = modify(fish_me, [('BOOLEAN', dict(operation='DIFFERENCE', solver='EXACT', object=cb.mesh("fcut")))])
finv = (Matrix.Translation(fc) @ Matrix.Diagonal((*fs, 1))).inverted()
def fish_col(p, n):
    c = mix('#f1f5f2', '#3d7ea6', sstep(-0.2, 0.15, p.z))
    c = mix(c, '#2b5f85', sstep(0.5, 0.9, sin(p.y * 9)) * sstep(0.1, 0.3, p.z) * 0.8)
    return c
b = B(); faces = b.add_mesh(fish_open, fish_col)
for f in faces:
    cen = f.calc_center_median(); q = finv @ cen
    if abs(q.length - 1) < 0.035 and f.normal.dot(fc - cen) > 0.02:
        for l in f.loops: l[b.col] = L(mix('#c0392b', '#5e1524', sstep(-0.9, -0.5, cen.y)))
fin = '#ff9f1c'
for sz in (-1, 1): b.sphere((0, 1.42, 0.24 * sz), 1, fin, scale=(0.04, 0.36, 0.2), rot=(radians(-32 * sz), 0, 0), u=12, v=8)
b.sphere((0, 0.15, 0.56), 1, fin, scale=(0.04, 0.42, 0.2), rot=(radians(-12), 0, 0), u=12, v=8)
for sx in (-1, 1):
    b.sphere((0.47 * sx, 0.0, -0.18), 1, fin, scale=(0.22, 0.26, 0.04), rot=(0, radians(35 * sx), radians(25 * sx)), u=12, v=8)
    ec = Vector((0.34 * sx, -0.5, 0.26))
    b.sphere(ec, 0.14, '#ffffff', u=14, v=10)
    b.sphere(ec + Vector((0.07 * sx, -0.08, 0.03)), 0.07, '#16161d', u=10, v=8)
obj("fish", b.mesh("fish"))

croc.location = (0, 0, 0)

# =====================================================================
# ROUND THREE: pieces for the extra environments
# =====================================================================
import random as _r; _r.seed(11)

# -- ice floe
b = B(); bm = b.bm; nseg = 9
fang = [2 * pi * k / nseg + _r.uniform(-0.18, 0.18) for k in range(nseg)]
frad = [1.14 + _r.uniform(-0.1, 0.12) for k in range(nseg)]
ring = lambda f, z: [bm.verts.new((f * frad[k] * cos(fang[k]), f * frad[k] * sin(fang[k]), z)) for k in range(nseg)]
ftop, fsnow, fbot = ring(1.0, 0.14), ring(0.87, 0.2), ring(0.84, -0.32)
fc = bm.verts.new((0, 0, 0.21))
for k in range(nseg):
    j = (k + 1) % nseg
    bm.faces.new((fc, fsnow[k], fsnow[j])); bm.faces.new((fsnow[k], ftop[k], ftop[j], fsnow[j])); bm.faces.new((ftop[k], fbot[k], fbot[j], ftop[j]))
bm.faces.new(fbot)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.normal_update()
b._paint(0, lambda p, n: mix('#5aaed8', '#c4e9f9', (p.z + 0.32) / 0.46))
for f in bm.faces:
    if f.normal.z > 0.5:
        col = L('#ffffff' if len(f.verts) == 3 else '#e3f3fc')
        for l in f.loops: l[b.col] = col
for x, y, r in [(0.45, 0.3, 0.2), (-0.5, -0.25, 0.16), (-0.1, 0.62, 0.13)]:
    b.sphere((x, y, 0.2), r, '#ffffff', scale=(1, 1, 0.35), u=10, v=6)
obj("pad_floe", b.mesh("pad_floe", angle=25))
floe_top = 0.2

# -- walrus (snout towards -Y)
wal_me = metablob("walrus", [
    ((0, 0.08, 0.3), (0.78, 0.84, 0.5)),
    ((0.25, -0.68, 0.24), (0.3, 0.27, 0.25)), ((-0.25, -0.68, 0.24), (0.3, 0.27, 0.25)),
], res=0.055, decim=0.5)
wtree, _k5 = bvh_of(wal_me)
def wal_col(p, n):
    c = mix('#b08060', '#8e6247', sstep(0.5, 0.0, p.z))
    for sx in (-1, 1): c = mix(c, '#d2a688', sstep(0.34, 0.16, (p - Vector((0.25 * sx, -0.72, 0.24))).length))
    return c
b = B(); b.add_mesh(wal_me, None)
bmesh.ops.bisect_plane(b.bm, geom=b.bm.verts[:] + b.bm.edges[:] + b.bm.faces[:], plane_co=(0, 0, -0.12), plane_no=(0, 0, 1), clear_inner=True)
b._paint(0, wal_col)
for sx in (-1, 1):
    for dx_, dz_ in [(-0.1, 0.02), (0.02, 0.07), (0.12, 0.0), (-0.04, -0.07), (0.08, -0.09)]:
        hit = wtree.ray_cast(Vector((0.25 * sx + dx_, -3, 0.24 + dz_)), Vector((0, 1, 0)))[0]
        if hit: b.sphere(hit, 0.018, '#4a3226', u=6, v=4)
    hit = wtree.ray_cast(Vector((0.3 * sx, -0.3, 3)), Vector((0, 0, -1)))[0]
    b.sphere(hit + Vector((0, -0.02, 0.0)), 0.065, '#16161d', u=10, v=8)
    b.sphere(hit + Vector((-0.02, -0.06, 0.04)), 0.02, '#ffffff', u=6, v=4)
    b.cone((0.2 * sx, -0.86, 0.08), 0.014, 0.07, 0.5, '#fff6e0', rot=(radians(-14), radians(6 * sx), 0), seg=10)
hit = wtree.ray_cast(Vector((0, -0.62, 3)), Vector((0, 0, -1)))[0]
b.sphere(hit + Vector((0, -0.05, -0.02)), 1, '#3b2418', scale=(0.11, 0.08, 0.06), u=10, v=6)
obj("pad_walrus", b.mesh("pad_walrus"))
walrus_top = wtree.ray_cast(Vector((0, 0.05, 3)), Vector((0, 0, -1)))[0].z

# -- beach ball
b = B(); bc = Vector((0, 0, 0.5)); brot = Euler((radians(24), radians(14), 0)); binv = brot.to_matrix().inverted()
b.sphere(bc, 0.76, None, rot=tuple(brot), u=24, v=16)
ballcols = ['#ff4d6d', '#ffffff', '#ffd23f', '#ffffff', '#3a86ff', '#ffffff']
def ball_col(p, n):
    q = binv @ (p - bc)
    if abs(q.z) > 0.7: return '#ffffff'
    return ballcols[int((atan2(q.y, q.x) + pi) / (2 * pi) * 6) % 6]
paint_faces(b, b.bm.faces[:], ball_col)
obj("pad_ball", b.mesh("pad_ball", angle=80))
ball_top = bc.z + 0.76

# -- air mattress (long axis X)
ribs = [-0.52 + 0.26 * k for k in range(5)]
mat_me = metablob("mattress", [((0.12, y, 0.07), (1.12, 0.17, 0.13)) for y in ribs] + [((-1.02, 0, 0.12), (0.24, 0.6, 0.17))], res=0.05, decim=0.45)
mtree, _k6 = bvh_of(mat_me)
def mat_col(p, n):
    if p.x < -0.86: return mix('#ffd23f', '#ffb703', sstep(0.2, 0.0, p.z))
    k = min(range(5), key=lambda i: abs(p.y - ribs[i]))
    return '#ff6b6b' if k % 2 == 0 else '#fff4e6'
b = B(); b.add_mesh(mat_me, mat_col)
obj("pad_mattress", b.mesh("pad_mattress"))
mattress_top = mtree.ray_cast(Vector((0.3, 0, 3)), Vector((0, 0, -1)))[0].z

# -- donut float
b = B(); bm = b.bm; Rd, rd, nu, nv, dz0 = 0.62, 0.3, 36, 14, 0.14; grid = []
for iu in range(nu):
    a = 2 * pi * iu / nu
    grid.append([bm.verts.new(((Rd + rd * cos(2 * pi * iv / nv)) * cos(a), (Rd + rd * cos(2 * pi * iv / nv)) * sin(a), dz0 + rd * sin(2 * pi * iv / nv))) for iv in range(nv)])
for iu in range(nu):
    for iv in range(nv):
        bm.faces.new((grid[iu][iv], grid[(iu + 1) % nu][iv], grid[(iu + 1) % nu][(iv + 1) % nv], grid[iu][(iv + 1) % nv]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
b._paint(0, lambda p, n: '#ff8fc8' if p.z > dz0 + 0.02 + 0.06 * sin(7 * atan2(p.y, p.x)) else '#e9b872')
for k in range(46):
    a = _r.uniform(0, 2 * pi); ph = _r.uniform(0.7, 2.4)
    pos = ((Rd + rd * cos(ph)) * cos(a), (Rd + rd * cos(ph)) * sin(a), dz0 + rd * sin(ph) + 0.004)
    b.box(pos, (0.075, 0.022, 0.022), _r.choice(['#ffffff', '#ffd23f', '#3a86ff', '#74d354', '#ff4d6d']), rot=(_r.uniform(0, 3), _r.uniform(-0.4, 0.4), _r.uniform(0, 3)))
obj("pad_donut", b.mesh("pad_donut"))
donut_top = dz0 + rd

# -- dragonfly (faces -Y, origin at the thorax) and one wing (root at origin, extends +X)
b = B()
b.tube([(0, 0.04 + 0.1 * k, 0.02 - 0.004 * k) for k in range(10)], lambda u: 0.036 * (1 - 0.55 * u), lambda p, n: mix('#19b5a5', '#0b6e66', sstep(0.2, 0.9, sin(p.y * 42))), seg=8)
b.sphere((0, -0.04, 0.02), 0.09, '#11998e', scale=(1, 1.45, 1), u=12, v=8)
b.sphere((0, -0.2, 0.03), 0.07, '#19b5a5', u=10, v=8)
for sx in (-1, 1): b.sphere((0.058 * sx, -0.235, 0.05), 0.056, '#ff5d8f', u=10, v=8)
obj("dfly_body", b.mesh("dfly_body"))
b = B(); b.sphere((0.36, 0, 0), 1, '#e6fbff', scale=(0.36, 0.08, 0.004), u=14, v=6)
obj("dfly_wing", b.mesh("dfly_wing"), None, (0, 0, 0), mat=MAT_WING)

# -- skip star (faces -Y)
b = B(); bm = b.bm
sv = [bm.verts.new(((0.3 if k % 2 == 0 else 0.13) * sin(2 * pi * k / 10), 0, (0.3 if k % 2 == 0 else 0.13) * cos(2 * pi * k / 10))) for k in range(10)]
sf, sb = bm.verts.new((0, -0.08, 0)), bm.verts.new((0, 0.08, 0))
for k in range(10):
    bm.faces.new((sf, sv[k], sv[(k + 1) % 10])); bm.faces.new((sb, sv[(k + 1) % 10], sv[k]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.normal_update()
for i_, f in enumerate(bm.faces):
    col = L('#ffe066' if i_ % 4 < 2 else '#f9b800')
    for l in f.loops: l[b.col] = col
obj("star", b.mesh("star", angle=5))

# -- ice chunk and a pool noodle (noodle is white so the game can tint it)
b = B(); bmesh.ops.create_icosphere(b.bm, subdivisions=2, radius=1)
for v in b.bm.verts:
    v.co *= 1 + 0.25 * noise.noise(v.co * 1.9 + Vector((5, 1, 2)))
    v.co = Vector((v.co.x * 0.5, v.co.y * 0.45, v.co.z * 0.42 + 0.1))
b.bm.normal_update()
paint_faces(b, b.bm.faces[:], lambda p, n: mix('#8fcdea', '#ffffff', sstep(0.1, 0.8, n.z)))
obj("ice_chunk", b.mesh("ice_chunk", angle=1))
b = B(); b.tube([(1.1 * sin(t), 1.1 * cos(t) - 1.1, 0.04) for t in [-0.9 + 0.15 * k for k in range(13)]], 0.085, '#ffffff', seg=10, taper=False)
obj("noodle", b.mesh("noodle"))

# =====================================================================
# EXPORT
# =====================================================================
meta = {"floe_top": floe_top, "walrus_top": walrus_top, "ball_top": ball_top, "mattress_top": mattress_top, "donut_top": donut_top, "shroom_top": 1.05, "croc_top": croc_top, "duck_top": duck_top, "hippo_top": hippo_top, "hat_at": list(hat_at), "mouth": list(mouth)}
tris = 0
for o in scene.objects:
    if o.type == 'MESH':
        o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        meta[o.name] = dict(min=[round(min(v[i] for v in bb), 3) for i in range(3)], max=[round(max(v[i] for v in bb), 3) for i in range(3)])
meta["tris"] = tris
json.dump(meta, open(OUT + "/meta.json", "w"), indent=1)
print("TRIS", tris)

props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
kw = dict(filepath=OUT + "/frog.glb", export_format='GLB', export_yup=True, export_apply=False)
if 'export_vertex_color' in props: kw['export_vertex_color'] = 'NAME'; kw['export_vertex_color_name'] = 'Col'
if 'export_all_vertex_colors' in props: kw['export_all_vertex_colors'] = False
if 'export_active_vertex_color_when_no_material' in props: kw['export_active_vertex_color_when_no_material'] = True
bpy.ops.export_scene.gltf(**kw)
bpy.ops.wm.save_as_mainfile(filepath=OUT + "/frog_models.blend")

# =====================================================================
# PREVIEW RENDERS
# =====================================================================
if RENDER:
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 40
    try: scene.cycles.use_denoising = True
    except Exception: pass
    world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.55, 0.78, 0.95, 1); bg.inputs[1].default_value = 0.9
    sun = bpy.data.lights.new("sun", 'SUN'); sun.energy = 3.2; sun.angle = radians(8)
    so = bpy.data.objects.new("sun", sun); scene.collection.objects.link(so); so.rotation_euler = (radians(50), 0, radians(-35))
    gm = bpy.data.meshes.new("ground"); gb = B(); gb.box((0, 0, -0.5), (60, 60, 1), '#3aa6b9'); gm = gb.mesh("ground")
    ground = obj("ground", gm); ground.location = (0, 0, -0.01)
    cam = bpy.data.cameras.new("cam"); co = bpy.data.objects.new("cam", cam); scene.collection.objects.link(co); scene.camera = co
    def look(pos, target, lens=50):
        co.location = pos; cam.lens = lens
        co.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    def show(names):
        for o in scene.objects:
            if o.type == 'MESH' and o.name != "ground": o.hide_render = o.name not in names
    def shot(path, w, h):
        scene.render.resolution_x = w; scene.render.resolution_y = h; scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
    base = ["frog_eyeL", "frog_eyeR", "frog_pupilL", "frog_pupilR", "frog_legL", "frog_legR", "frog_armL", "frog_armR"]
    which = sys.argv[sys.argv.index("--shots") + 1].split(",") if "--shots" in sys.argv else ["a", "b", "c", "d"]
    if "a" in which:
        show(base + ["frog_body", "hat_party"]); look((1.6, -3.0, 1.3), (0, 0, 0.5), 60); shot(OUT + "/frog_a.png", 700, 700)
    if "b" in which:
        show(base + ["frog_body_open", "hat_crown"]); look((-1.2, -3.2, 1.0), (0, 0, 0.5), 60); shot(OUT + "/frog_b.png", 700, 700)
    if "d" in which:
        show(base + ["frog_body", "hat_propeller", "hat_propeller_blades"]); look((2.6, 2.0, 2.2), (0, 0, 0.45), 60); shot(OUT + "/frog_d.png", 700, 700)
    if "c" in which:
        frog.location = (0, -100, 0)
        lay = {"pad_lily": (-4.4, 1.2), "pad_lotus": (-1.9, 1.6), "pad_log": (1.0, 1.9), "pad_turtle": (-3.3, -1.3), "pad_duck": (-0.6, -1.0),
               "pad_hippo": (2.2, -0.9), "reed": (3.4, 1.6), "rock": (4.2, -0.3), "fly_body": (0.9, -2.2), "fly_wingL": (0.9 - 0.02, -2.18), "fly_wingR": (0.92, -2.18)}
        for n, (x, y) in lay.items():
            o = scene.objects[n]; o.location.x = x; o.location.y = y
            if n.startswith("fly"): o.location.z += 0.6;
        scene.objects["pad_turtle"].rotation_euler.z = radians(-25); scene.objects["pad_duck"].rotation_euler.z = radians(20)
        scene.objects["pad_hippo"].rotation_euler.z = radians(25)
        show(list(lay.keys())); look((0, -11.5, 7.5), (0, 0.1, 0.1), 62); shot(OUT + "/props.png", 1400, 800)
    if "e" in which:
        frog.location = (0, 0, 0)
        for n in ("hat_viking", "hat_wizard", "hat_cone", "frog_ring"):
            o = scene.objects[n]; o.parent = None; o.location.z = 0.0
        scene.objects["frog_ring"].location.z = 0.15
        lay = {"pad_croc": (-2.4, 1.3), "pad_shroom": (1.1, 1.5), "fish": (3.3, 0.6), "flyg_body": (0.3, -1.9), "fly_wingL": (0.28, -1.88), "fly_wingR": (0.32, -1.88),
               "hat_viking": (-3.6, -1.6), "hat_wizard": (-2.5, -1.7), "hat_cone": (-1.4, -1.8), "frog_ring": (2.0, -1.6)}
        for n, (x, y) in lay.items():
            o = scene.objects[n]; o.location.x = x; o.location.y = y
            if n.startswith("fly"): o.location.z += 0.5
        scene.objects["fish"].location.z = 0.75; scene.objects["fish"].rotation_euler = (radians(-55), 0, radians(25))
        scene.objects["pad_croc"].rotation_euler.z = radians(-18)
        scene.objects["pad_croc_jaw"].rotation_euler.y = radians(-28)
        show(list(lay.keys()) + ["pad_croc_jaw"]); look((0, -10.5, 7.0), (0, 0.0, 0.2), 62); shot(OUT + "/props2.png", 1400, 800)
    if "f" in which:
        frog.location = (0, -200, 0)
        for o in scene.objects:
            if o.type == 'MESH' and o.name != "ground" and o.parent is None: o.location = (0, -300, 0)
        lay = {"pad_floe": (-3.3, 1.5), "pad_walrus": (-0.6, 1.7), "pad_ball": (1.7, 1.6), "pad_mattress": (-2.6, -1.2), "pad_donut": (0.6, -1.0),
               "dfly_body": (2.4, -1.3), "star": (3.5, 1.2), "ice_chunk": (3.6, -0.4), "noodle": (2.5, -2.6)}
        for n, (x, y) in lay.items(): scene.objects[n].location = (x, y, 0)
        scene.objects["dfly_body"].location.z = 0.7; scene.objects["dfly_body"].rotation_euler.z = radians(-35); scene.objects["star"].location.z = 0.6
        scene.objects["pad_walrus"].rotation_euler.z = radians(-15); scene.objects["pad_mattress"].rotation_euler.z = radians(12)
        show(list(lay.keys())); look((0, -10.5, 7.0), (0, 0.0, 0.2), 62); shot(OUT + "/props3.png", 1400, 800)
print("DONE")
