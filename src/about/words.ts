// All words of the pages About and Privacy.

export const ABOUT = {
  title: 'What is something you can’t live without?',
  intro: [
    'Everyone has a few things they cherish deeply: an old camera, a keychain, something that’s uniquely you. Splat turns these items into 3D for you to share with the world.',
    'Put your object on a table, walk around it while you film, then flip it over to show the bottom. Your phone builds a 3D copy that you can turn around, look at up close and keep.',
  ],
  how: 'How it works',
  /** `detail` is for those who want to know more. */
  steps: {
    cut: {
      name: 'Cut out',
      text: 'Tap your object, and Splat follows it from picture to picture. The table and the room are left behind.',
      detail:
        'A small vision model, EdgeTAM, runs inside the browser. It remembers the pictures it has already seen, so it keeps hold of the object as the angle changes. A browser that can’t run it gets a simpler model that looks at each picture separately.',
    },
    locate: {
      name: 'Locate',
      text: 'Before Splat can build anything, it has to know where your phone was for each picture. It works that out from the room.',
      detail:
        'It finds small, distinctive points (SIFT features), matches them between pictures and solves for the position of every camera, which is known as structure from motion. It uses only the room, which stays still when you flip your object.',
    },
    measure: {
      name: 'Measure',
      text: 'When you move, things close to you shift more than things far away. Splat uses that to measure the shape of your object.',
      detail:
        'For each pixel, the phone’s graphics chip tries up to 80 distances and compares the picture with up to five of its neighbours. The answers from all pictures then vote on a 128 × 128 × 128 grid, where each small cube is either inside the object or outside it.',
    },
    paint: {
      name: 'Paint',
      text: 'The shape is covered in tiny, flat dots of colour that overlap like roof tiles. Each dot is a splat.',
      detail:
        'Gaussian splats are laid straight onto the measured surface, smaller where there is print or an edge. Their colours come from your pictures, without the light that the table throws on the object.',
    },
  },
  more: [
    ['Yours to keep', 'On an iPhone or iPad you can save your object as a USDZ file. It opens with a tap, and in AR you can stand it on your own table. A Mac opens the file too.'],
    ['What is still hard', 'Glass, mirrors and things as thin as a wire are still difficult. So is a plain object on a plain table, because there is so little to compare between two pictures.'],
  ],
  built: 'Built with',
  software: [
    ['EdgeTAM and MediaPipe', 'cut the object out'],
    ['Splat.js', 'finds the cameras'],
    ['Spark and three.js', 'draw the splats'],
    ['React', 'runs the page'],
  ],
  licences: 'All software and licences',
  madeBy: 'Made by',
  maker: 'Jasper Sun',
  makerPage: 'https://jaspersun.ca',
} as const;

// Everything here has to stay true of the published site: change it together with what it describes.
export const PRIVACY = {
  title: 'What you scan stays on your phone',
  intro: 'Splat turns the things you cherish into 3D right on your phone. Nothing you film is uploaded, so I never see your pictures or your object. What you save is yours, and you decide who gets it.',
  points: [
    ['While you scan', 'As you walk around your object, Splat picks sharp pictures from your camera. It never records sound, and the camera is off when you’re not scanning. An iPhone also asks for motion, which tells Splat which way is up and how you move. Later it lets your finished object lean a little when you tilt your phone.'],
    ['What your phone keeps', 'Your last object stays in your browser so you can open it again, and so do the pictures from your last scan. Those show the room around your object too. Your next object replaces them, or you can clear the data for this site in your browser’s settings. The browser may also remove them by itself, for example when it runs out of space.'],
    ['What is counted', 'When you finish filming, and when your object is built, your phone adds one to a total. That way I know how many scans were made and how many became an object, but not who made them or what they show. Cloudflare also counts visits for me: which page was opened, where the visitor came from, their country, the kind of device and browser, and how fast the page loaded.'],
    ['When you visit', 'There are no accounts, no ads and no cookies. Cloudflare hosts the site and, like any web host, sees the IP address of whoever opens a page.'],
  ],
} as const;
