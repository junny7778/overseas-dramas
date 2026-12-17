"""Build app-sized RGBA assets from the read-only prototype handoff; never edit sources."""
from pathlib import Path
import shutil
import subprocess
app=Path(__file__).resolve().parent.parent
source=app.parents[2]/'prototypes/drama/assets/migration'
for source_file in (source/'icons').glob('*.png'):
    destination=app/'src/static/icons'/source_file.name
    shutil.copyfile(source_file,destination)
    size=320 if source_file.stem=='crown' else 240 if source_file.stem in ['toolbox','supportArt','gift','phoneArt','stateEmpty','stateNetwork','stateRemoved'] else 180
    subprocess.run(['sips','-Z',str(size),str(destination)],check=True,stdout=subprocess.DEVNULL)
for source_file in (source/'controls').glob('*.png'):
    shutil.copyfile(source_file,app/'src/static/controls'/source_file.name)
shutil.copyfile(source/'photos/avatar.png',app/'src/static/photos/avatar.png')
print('Prepared independent transparent PNG assets; prototype originals preserved.')
