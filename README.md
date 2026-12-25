# Bradley Ink

development for a github page to host my portfolio

After changing `styles.css` or a script, run `./stamp.sh` before committing.

`vendor/three-0.188.0.min.js` is [three.js](https://threejs.org) (MIT), bundled with esbuild down to the
classes that `solar.js` uses. To rebuild it, bundle this line as an ES module:

```js
export { WebGLRenderer, Scene, OrthographicCamera, Mesh, SphereGeometry, RingGeometry, ShaderMaterial, TextureLoader, Vector3, Matrix4, DoubleSide } from 'three';
```

The maps in `assets/planets` are resized from [Solar System Scope](https://www.solarsystemscope.com/textures/)
(CC BY 4.0), with clouds added to Earth. Ceres is NASA's PIA20354 (NASA/JPL-Caltech/UCLA/MPS/DLR/IDA), made grey.
