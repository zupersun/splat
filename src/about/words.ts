// All words of the pages About and Privacy.

export const ABOUT = {
  title: 'I made Splat for the objects people keep close',
  intro: [
    'Everyone has a few things they live with every day: a favourite mug, a set of keys, an old camera. They say a lot about the person who owns them. Splat turns them into 3D, with nothing but a phone.',
    'Put your object on a table, walk around it while you film, then flip it over to show the bottom. Your phone builds a 3D copy that you can turn around, look at up close and keep.',
    'I wanted all of it to happen in a web page, on the phone itself. There is no app to install, and what you film isn’t sent to a server.',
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
        'It finds small, distinctive points (SIFT features), matches them between pictures and solves for the position of every camera, which is known as structure from motion. The object is left out of this on purpose. The room stays still when you flip the object over, so one solve covers the whole film.',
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
        'Gaussian splatting usually starts with a loose cloud and adjusts it thousands of times until it matches the pictures. My first version did that, and a cube came out as fog and spikes. Now the surface is measured first and the splats are laid straight onto it, smaller where there is print or an edge. The light that the table throws on the object is taken out of the colours.',
    },
  },
  more: [
    ['Yours to keep', 'On an iPhone or iPad you can save your object as a USDZ file. It opens with a tap, and in AR you can stand it on your own table. A Mac opens the file too. On an Android phone you can look at your object here, on the site.'],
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
  title: 'Your pictures stay on your phone',
  intro: 'Splat doesn’t upload anything you film. Your phone does all the work, so I never see your pictures or your objects.',
  points: [
    ['Camera', 'It’s on only while you scan. Splat takes still pictures with it and never records sound.'],
    ['Motion', 'An iPhone asks for this separately. It tells Splat which way is up and how you move around the object. Afterwards it makes the finished object lean a little when you tilt your phone.'],
    ['What is kept', 'The pictures of your last scan, with the room in them, and your last object stay in your browser, so you can open them again. A new object replaces them, and a browser that runs out of space may remove them. To delete them yourself, clear the data for this site in your browser’s settings.'],
    ['Files you save', 'They’re yours. Keep them or send them to anyone. I don’t get a copy.'],
    ['Tracking', 'There are no accounts, no ads, no cookies and no analytics.'],
    ['Hosting', 'The site is hosted by Cloudflare. Like any web host, they see the IP address of whoever opens a page. They get nothing from your scan.'],
  ],
} as const;
