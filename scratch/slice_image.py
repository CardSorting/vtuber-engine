import os
from PIL import Image, ImageDraw, ImageFilter

def slice_avatar_advanced():
    image_path = "/Users/bozoegg/.gemini/antigravity-ide/brain/1c2b5d09-a079-4f22-b919-f22efc9b9380/chef_avatar_base_1784450315384.png"
    img = Image.open(image_path).convert("RGBA")
    width, height = img.size
    
    # 1. Background Mask Detection
    # Create a temporary image for flood fill detection
    detect_img = img.copy()
    draw = ImageDraw.Draw(detect_img)
    
    # We flood fill from all four corners with a key color to map the background
    key_color = (0, 255, 0, 255)
    ImageDraw.floodfill(detect_img, (0, 0), key_color, thresh=22)
    ImageDraw.floodfill(detect_img, (width - 1, 0), key_color, thresh=22)
    ImageDraw.floodfill(detect_img, (0, height - 1), key_color, thresh=22)
    ImageDraw.floodfill(detect_img, (width - 1, height - 1), key_color, thresh=22)
    
    # 2. Generate Initial Alpha Mask (255 for character, 0 for background)
    mask = Image.new("L", (width, height), 255)
    mask_pixels = mask.load()
    detect_pixels = detect_img.load()
    
    for y in range(height):
        for x in range(width):
            if detect_pixels[x, y] == key_color:
                mask_pixels[x, y] = 0
                
    # 3. Refine Mask to Eliminate White Halo (Erosion & Feathering)
    # Erode the mask: MinFilter shrinks white areas (255) in L images. 
    # A size of 3 translates to 1 pixel erosion, removing the white boundary pixels.
    eroded_mask = mask.filter(ImageFilter.MinFilter(3))
    
    # Smooth (feather) the eroded mask slightly to make the edges soft
    feathered_mask = eroded_mask.filter(ImageFilter.GaussianBlur(1.0))
    
    # 4. Color Bleed / Edge Expansion (VFX Matte Trick)
    # To prevent white fringes at semi-transparent borders, we create a background-blurred color plate.
    # We blur the RGB channels of the original image, then paste the original image over it.
    # This bleeds the character's boundary colors outward into the transparency zone.
    r, g, b, a = img.split()
    
    # Create blurred color channels to serve as border fillers
    r_bleed = r.filter(ImageFilter.GaussianBlur(3))
    g_bleed = g.filter(ImageFilter.GaussianBlur(3))
    b_bleed = b.filter(ImageFilter.GaussianBlur(3))
    
    # Recompose the bleed image
    bleed_img = Image.merge("RGB", (r_bleed, g_bleed, b_bleed)).convert("RGBA")
    
    # Paste the original character over the bleed image using the eroded mask
    bleed_img.paste(img, (0, 0), mask=eroded_mask)
    
    # 5. Apply the Feathered Mask as the final Alpha channel
    final_img = Image.merge("RGBA", (bleed_img.split()[0], bleed_img.split()[1], bleed_img.split()[2], feathered_mask))
    
    # 6. Slice and Save Crops
    output_dir = "/Users/bozoegg/Desktop/vtuber-engine/frontend/public/assets"
    os.makedirs(output_dir, exist_ok=True)
    
    # Crop Head (y=0 to y=575) - encapsulates hat, hair, face, neck
    head_box = (0, 0, width, 575)
    head_img = final_img.crop(head_box)
    head_img.save(os.path.join(output_dir, "chef_head.png"), "PNG")
    
    # Crop Body (y=490 to y=1024) - encapsulates jacket and scarf
    body_box = (0, 490, width, height)
    body_img = final_img.crop(body_box)
    body_img.save(os.path.join(output_dir, "chef_body.png"), "PNG")
    
    print("Advanced slicing and processing complete!")
    print(f"Mask eroded and feathered. Edge color bleeding applied to prevent white halos.")
    print(f"Saved chef_head.png ({head_img.size}) and chef_body.png ({body_img.size}) in {output_dir}")

if __name__ == "__main__":
    slice_avatar_advanced()
