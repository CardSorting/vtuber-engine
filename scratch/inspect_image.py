from PIL import Image

image_path = "/Users/bozoegg/.gemini/antigravity-ide/brain/1c2b5d09-a079-4f22-b919-f22efc9b9380/chef_avatar_base_1784450315384.png"
img = Image.open(image_path)
print("Dimensions:", img.size)
print("Mode:", img.mode)
