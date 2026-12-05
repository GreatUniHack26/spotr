"""Photoreal Cycles still of the Spotr bubble (glass + earbud + dumbbell).

    blender --background --python apps/web/blender/render_bubble.py

Writes public/render/bubble.png on black (the page blends it with mix-blend-mode: screen).
Used for the link-preview image, the final call to action and as the no-WebGL fallback.
Reuses the geometry from build_models.py so it matches the live 3D hero exactly.
"""

import importlib.util
import math
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "render", "bubble.png")
SIZE = 1400  # cropped to 860x860 around the bubble afterwards (see README)

spec = importlib.util.spec_from_file_location("build_models", os.path.join(HERE, "build_models.py"))
bm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bm)


def glass_material():
    m = bpy.data.materials.new("GlassReal")
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (1, 1, 1, 1)
    p.inputs["Roughness"].default_value = 0.0
    p.inputs["IOR"].default_value = 1.18
    p.inputs["Transmission Weight"].default_value = 1.0
    p.inputs["Coat Weight"].default_value = 1.0
    p.inputs["Coat Roughness"].default_value = 0.0
    return m


def area(name, loc, size, energy, color=(1, 1, 1), shape="RECTANGLE", size_y=None):
    bpy.ops.object.light_add(type="AREA", location=loc)
    light = bpy.context.active_object
    light.name = name
    light.data.shape = shape
    light.data.size = size
    if size_y is not None:
        light.data.size_y = size_y
    light.data.energy = energy
    light.data.color = color
    light.visible_transmission = False
    # Aim at the origin.
    direction = -light.location.normalized()
    light.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return light


def main():
    bm.reset()
    white = bm.material("EarbudWhite", (0.96, 0.96, 0.94), roughness=0.2)
    dark = bm.material("Grille", (0.02, 0.02, 0.02), roughness=0.6)
    lime = bm.material("Lime", (0.48, 0.89, 0.03), roughness=0.25, emission=(0.48, 0.89, 0.03), strength=0.5)
    shell = bm.bubble()
    shell.data.materials.clear()
    shell.data.materials.append(glass_material())
    # Hollow, thin-walled glass: a solid block would warp everything inside it.
    solid = shell.modifiers.new("shell", "SOLIDIFY")
    solid.thickness = 0.045
    solid.offset = -1
    bm.apply_all(shell)
    bm.earbud(white, dark)
    bm.dumbbell(lime)

    # Same slight turn as the web scene.
    bpy.ops.object.empty_add(location=(0, 0, 0))
    root = bpy.context.active_object
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.parent is None:
            o.parent = root
    root.rotation_euler = (math.radians(-4), 0, math.radians(14))

    bpy.ops.object.camera_add(location=(0, -9.2, 0), rotation=(math.radians(90), 0, 0))
    cam = bpy.context.active_object
    cam.data.lens = 72
    bpy.context.scene.camera = cam

    # Lighting after the logo: hard white highlight top-left, soft fill, lime glow bottom-right.
    # Nothing sits between camera and bubble, so reflections land only on the rim.
    area("Key", (-3.5, -3, 4), 0.35, 650, size_y=6, shape="RECTANGLE")
    area("KeySoft", (-5, 0.5, 3), 3, 350)
    area("Rim", (4, 2, 3), 1.5, 500)
    area("Lime", (1.2, 1.2, -3.4), 2.0, 420, color=(0.62, 0.95, 0.15), shape="DISK")
    # Rim panels just outside the frame, level with the bubble: they only appear as
    # bright fresnel reflections along its edges (white top-left, lime bottom-right).
    area("PanelL", (-4.2, 0.2, 0.4), 2.2, 380, size_y=9)
    area("PanelT", (-0.4, 0.2, 4.2), 9, 420, size_y=2.2)
    area("PanelR", (4.2, 0.2, -0.4), 2.2, 220, color=(0.75, 0.97, 0.4), size_y=9)
    area("PanelB", (0.4, 0.2, -4.2), 9, 380, color=(0.62, 0.95, 0.15), size_y=2.2)
    area("LimeEdge", (3.6, -0.5, -2.2), 0.4, 260, color=(0.62, 0.95, 0.15), size_y=3)

    # Pure black studio; the glass edges are drawn by the panels below instead.
    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0, 0, 0, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0
    bpy.context.scene.world = world

    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = 192
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 16
    s.cycles.transmission_bounces = 16
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        s.cycles.device = "GPU"
    except Exception:
        pass
    s.render.resolution_x = s.render.resolution_y = SIZE
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Punchy"
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGB"
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    s.render.filepath = OUT
    bpy.ops.render.render(write_still=True)
    print("rendered", OUT, os.path.getsize(OUT))


main()
