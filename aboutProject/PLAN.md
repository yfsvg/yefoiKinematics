# yefoiKinematics

A browser playground for forward and inverse kinematics in 2D and 3D. You move sliders or drag a target, the robot arm moves, and the linear algebra is always available in a side panel or whatever so students can let it happen.

After doing some basic research, found very little good alternatives for web-based, easy and accessible tools that help people do that. **The goal is to be operational the MOMENT you click the link**, no install no hassle or whatever. It should be instant, frictionless, and easy to learn from as well.

Can also include sidebar info discussing topics, press a button and an example scenario appears, etc.

## Stack
1. Rendering (2D + 3D): Three.js. REASON why is because it keeps the visual style consistent, and also means that its seamless switching between 2D and 3D, no extra learning stuff, and everything just WORKS the same. Might be some performance issues down the line with using three.js in 2D, we'll have to see then, but from my perspective this is the easiest programming path right now.
2. Frontend: All vanilla html / css in order to keep things simple, this project is gonna have like 4 pages total anyways
3. UI help: LaTeX obviously for rendering math as sliders move, KaTeX maybe if demanded although not familiar with that thing yet.

## Repo layout
```
yefoiKinematics/
├── index.html (Landing page)
├── fk2d.html
├── fk3d.html
├── ik2d.html
├── ik3d.html
├── style.css
├── js/
│   ├── math.js (Plain math: angles, matrices, eigenvalues)
│   ├── solvers2d.js (All 6 IK solvers, used by both pages)
│   ├── shared2d.js (Canvas, robot drawing, readouts, saving the arm)
│   ├── fk2d.js (FK page + its challenge)
│   ├── ik2d.js (IK page: target, solving, presets, race)
│   ├── ikviews2d.js (IK drawings, analysis panels, charts)
│   ├── iklearn2d.js (Pseudocode, guessing, IK challenges)
│   ├── ui.js (Tooltips and copy buttons)
│   ├── fk3d.js, ik3d.js, shared3d.js (Empty until 3D)
├── PLAN.md
└── README.md
```

## What is next
1. Simulation objects: the box in the sidebar doesn't do anything yet. Obstacles first, then collision with the links, then solvers that avoid them
2. Trajectories: move the target along a path and plot the joint angles over time
3. 3D: DH parameters, then quaternions for the orientation. The solvers need 3 position rows and 3 rotation rows in the Jacobian
4. Solvers that move prismatic joints, right now IK leaves them alone

## Big stretch ideas
- Quiz mode to truly strengthen the educational framing
- Additional info to the side that explains foundational concepts so its a self-standing learning app rather than JUST a lone app.
- Prismatic joints!
- Exporting functions for scenarios, DH tables, and matrices








# Contact
Contact me at:
@yefoi on discord 😹
yifeichengmi@gmail.com on email 🙀