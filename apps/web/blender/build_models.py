"""Builds the Spotr hero models and exports public/models/spotr.glb.

Run headless:
    blender --background --python apps/web/blender/build_models.py

Axes: modelled Z-up with the viewer at -Y; the glTF exporter converts to Y-up, +Z toward camera.
Objects: Bubble (squircle glass shell), Earbud, EarbudGrille, Dumbbell. Materials are named so the
web scene can override them (glass/emissive are tuned in three.js, not baked here).
"""

import math
import os

import bpy
import bmesh

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "models", "spotr.glb")


def reset():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for block in (bpy.data.meshes, bpy.data.materials):
        for item in list(block):
            block.remove(item)


def material(name, color, roughness=0.3, metallic=0.0, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = roughness
    p.inputs["Metallic"].default_value = metallic
    if emission:
        p.inputs["Emission Color"].default_value = (*emission, 1)
        p.inputs["Emission Strength"].default_value = strength
    return m


def apply_all(obj):
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def shade_smooth(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def bubble():
    """Squircle: bevelled cube, then subdivided, which gives the soft iOS-icon silhouette."""
    bpy.ops.mesh.primitive_cube_add(size=2.5)
    o = bpy.context.active_object
    o.name = "Bubble"
    o.scale = (1, 0.82, 1)
    bpy.ops.object.transform_apply(scale=True)
    bev = o.modifiers.new("bevel", "BEVEL")
    bev.width = 0.92
    bev.segments = 8
    bev.profile = 0.55
    sub = o.modifiers.new("sub", "SUBSURF")
    sub.levels = 3
    sub.render_levels = 3
    apply_all(o)
    shade_smooth(o)
    o.data.materials.append(material("Glass", (1, 1, 1), roughness=0.02))
    return o


def earbud(white, dark):
    # Head: two overlapping spheres fused by voxel remesh into one smooth shell.
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.42, segments=48, ring_count=32, location=(0, 0, 0))
    head = bpy.context.active_object
    head.scale = (1.0, 0.9, 0.92)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.26, segments=32, ring_count=24, location=(0.2, -0.08, -0.12))
    nub = bpy.context.active_object
    # Stem: capsule angled down and slightly back.
    bpy.ops.mesh.primitive_cylinder_add(radius=0.13, depth=1.05, vertices=48, location=(-0.1, 0.02, -0.68))
    stem = bpy.context.active_object
    stem.rotation_euler = (0, math.radians(-10), 0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.13, segments=32, ring_count=16, location=(-0.01, 0.02, -1.2))
    cap = bpy.context.active_object
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.15, segments=32, ring_count=16, location=(-0.04, 0.02, -0.3))
    neck = bpy.context.active_object

    body = join([head, nub, stem, cap, neck], "Earbud")
    bpy.ops.object.transform_apply(rotation=True, scale=True)
    rem = body.modifiers.new("remesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.011
    sm = body.modifiers.new("smooth", "SMOOTH")
    sm.factor = 0.8
    sm.iterations = 18
    dec = body.modifiers.new("dec", "DECIMATE")
    dec.ratio = 0.55
    apply_all(body)
    shade_smooth(body)
    body.data.materials.append(white)

    # Speaker grille (front, toward viewer) and stem tip, as a separate dark mesh.
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.07, segments=24, ring_count=12, location=(0.2, -0.34, 0.06))
    g1 = bpy.context.active_object
    g1.scale = (1.9, 0.5, 0.9)
    g1.rotation_euler = (0, math.radians(-35), 0)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.08, depth=0.02, vertices=32, location=(-0.01, 0.02, -1.33))
    g2 = bpy.context.active_object
    grille = join([g1, g2], "EarbudGrille")
    bpy.ops.object.transform_apply(rotation=True, scale=True)
    shade_smooth(grille)
    grille.data.materials.append(dark)

    # Parent grille to earbud so they move together; pose like the logo (head up-right, stem down-left).
    grille.parent = body
    body.location = (-0.12, 0.05, 0.32)
    body.rotation_euler = (math.radians(4), math.radians(26), math.radians(-14))
    return body


def dumbbell(lime):
    parts = []
    bpy.ops.mesh.primitive_cylinder_add(radius=0.075, depth=0.78, vertices=40, rotation=(0, math.radians(90), 0))
    parts.append(bpy.context.active_object)
    for x, r, d in [(-0.36, 0.21, 0.13), (-0.51, 0.16, 0.11), (0.36, 0.21, 0.13), (0.51, 0.16, 0.11)]:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, vertices=64, location=(x, 0, 0), rotation=(0, math.radians(90), 0))
        plate = bpy.context.active_object
        bev = plate.modifiers.new("bevel", "BEVEL")
        bev.width = 0.035
        bev.segments = 5
        apply_all(plate)
        parts.append(plate)
    for x in (-0.6, 0.6):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.07, segments=32, ring_count=16, location=(x, 0, 0))
        parts.append(bpy.context.active_object)
    db = join(parts, "Dumbbell")
    bpy.ops.object.transform_apply(rotation=True, scale=True)
    shade_smooth(db)
    db.data.materials.append(lime)
    db.location = (0.4, -0.15, -0.58)
    db.rotation_euler = (0, math.radians(-34), 0)
    return db


def main():
    reset()
    white = material("EarbudWhite", (0.96, 0.96, 0.94), roughness=0.22)
    dark = material("Grille", (0.02, 0.02, 0.02), roughness=0.6)
    lime = material("Lime", (0.48, 0.89, 0.03), roughness=0.3, emission=(0.48, 0.89, 0.03), strength=0.6)
    bubble()
    earbud(white, dark)
    dumbbell(lime)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=7,
    )
    print("exported", OUT, os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
