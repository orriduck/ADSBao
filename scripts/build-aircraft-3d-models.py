import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector

REPO_ROOT = "/Users/ruyyi/Devs/ADSBao"
SVG_DIR = os.path.join(REPO_ROOT, "public/icons/aircraft")
OUT_DIR = os.path.join(REPO_ROOT, "public/models/aircraft")

HELICOPTER_NAMES = {
    "as32", "as65", "ec20", "ec35", "ec45", "gazl", "gyro",
    "h47", "h60", "h64", "lynx", "mi24", "nh90", "r44",
    "s61", "tigr", "uh1", "v22",
}

TANDEM_ROTOR_NAMES = {"h47"}
TILT_ROTOR_NAMES = {"v22"}


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def add_fuselage_spine(bm, min_y, max_y, is_heli):
    """Add a sculpted 3D fuselage dorsal ridge and vertical tail fin."""
    length = max_y - min_y
    if length < 0.15:
        return

    # Subtle rounded dorsal fuselage capsule along centerline (X=0)
    fuse_len = length * (0.62 if is_heli else 0.78)
    fuse_r = 0.048 if is_heli else 0.042
    center_y = (min_y + max_y) * 0.5 + (0.04 if is_heli else 0.02)

    ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in ret["verts"]:
        v.co.x *= fuse_r
        v.co.y = v.co.y * (fuse_len * 0.5) + center_y
        v.co.z = v.co.z * (fuse_r * 1.15) + 0.024

    # Vertical tail stabilizer fin at the rear of the fuselage
    tail_y0 = min_y + length * 0.03
    tail_y1 = min_y + length * (0.19 if is_heli else 0.24)
    tail_h = 0.11 if is_heli else 0.14
    fin_half_w = 0.010

    v0 = bm.verts.new((-fin_half_w, tail_y0, 0.02))
    v1 = bm.verts.new((fin_half_w, tail_y0, 0.02))
    v2 = bm.verts.new((fin_half_w, tail_y1, 0.02))
    v3 = bm.verts.new((-fin_half_w, tail_y1, 0.02))

    # Swept top of vertical stabilizer
    top_y0 = tail_y0 - 0.02
    top_y1 = tail_y0 + (tail_y1 - tail_y0) * 0.42
    v4 = bm.verts.new((-fin_half_w * 0.45, top_y0, tail_h))
    v5 = bm.verts.new((fin_half_w * 0.45, top_y0, tail_h))
    v6 = bm.verts.new((fin_half_w * 0.45, top_y1, tail_h))
    v7 = bm.verts.new((-fin_half_w * 0.45, top_y1, tail_h))

    for quad in [
        (v0, v1, v5, v4),
        (v1, v2, v6, v5),
        (v2, v3, v7, v6),
        (v3, v0, v4, v7),
        (v4, v5, v6, v7),
    ]:
        try:
            bm.faces.new(quad)
        except ValueError:
            pass


def build_single_model(svg_path, out_path, name):
    clear_scene()
    bpy.ops.import_curve.svg(filepath=svg_path)

    curves = [obj for obj in bpy.context.scene.objects if obj.type == "CURVE"]
    if not curves:
        return False

    # Prepare curves: lower resolution for crisp lightweight mesh, 2D fill
    for obj in curves:
        obj.data.dimensions = "2D"
        obj.data.fill_mode = "BOTH"
        obj.data.resolution_u = 3
        obj.data.extrude = 0.0
        obj.data.bevel_depth = 0.0

    # Convert all curves to meshes
    bpy.ops.object.select_all(action="DESELECT")
    for obj in curves:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = curves[0]
    bpy.ops.object.convert(target="MESH")

    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()

    obj = bpy.context.view_layer.objects.active
    obj.name = "airframe"

    # Apply transforms and normalize bounding box to exactly 1.0 max horizontal span
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bm = bmesh.new()
    bm.from_mesh(obj.data)

    if len(bm.verts) < 3:
        bm.free()
        return False

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    span_x = max_x - min_x
    span_y = max_y - min_y
    max_span = max(span_x, span_y, 1e-6)
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5

    for v in bm.verts:
        v.co.x = (v.co.x - cx) / max_span
        v.co.y = (v.co.y - cy) / max_span
        v.co.z = 0.0

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.004)
    bmesh.ops.dissolve_degenerate(bm, dist=0.002, edges=bm.edges)

    # Extrude 2D silhouette into a solid 3D slab (z from -0.018 to +0.022)
    geom = bm.faces[:]
    if geom:
        ret = bmesh.ops.extrude_face_region(bm, geom=geom)
        extruded_verts = [ele for ele in ret["geom"] if isinstance(ele, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, vec=Vector((0.0, 0.0, 0.032)), verts=extruded_verts)
        bmesh.ops.translate(bm, vec=Vector((0.0, 0.0, -0.012)), verts=bm.verts[:])

    # Add sculpted 3D fuselage spine & vertical tail fin
    is_heli = name in HELICOPTER_NAMES
    norm_min_y = (min_y - cy) / max_span
    norm_max_y = (max_y - cy) / max_span
    add_fuselage_spine(bm, norm_min_y, norm_max_y, is_heli)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)

    bm.to_mesh(obj.data)
    bm.free()

    # Decimate heavy curves gently so every GLB stays lightweight (~10-16 KB)
    if len(obj.data.polygons) > 380:
        mod = obj.modifiers.new(name="Decimate", type="DECIMATE")
        mod.ratio = max(0.22, 340.0 / len(obj.data.polygons))
        bpy.ops.object.modifier_apply(modifier=mod.name)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_normals=True,
        export_texcoords=False,
        export_materials="NONE",
        export_yup=False,
    )
    return True


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    only = set(argv) if argv else None

    os.makedirs(OUT_DIR, exist_ok=True)
    files = sorted(f for f in os.listdir(SVG_DIR) if f.endswith(".svg"))
    ok_count = 0
    failed = []
    for filename in files:
        name = filename[:-4]
        if only and name not in only:
            continue
        svg_path = os.path.join(SVG_DIR, filename)
        out_path = os.path.join(OUT_DIR, f"{name}.glb")
        try:
            if build_single_model(svg_path, out_path, name):
                ok_count += 1
            else:
                failed.append(name)
        except Exception as exc:
            print(f"FAIL {name}: {exc}", file=sys.stderr)
            failed.append(name)

    print(f"Built {ok_count} 3D aircraft GLB models (failed: {len(failed)}: {failed})")


if __name__ == "__main__":
    main()
