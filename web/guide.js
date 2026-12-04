// Info cards and the automatic tour.

const CARDS = {
  city: {
    title: 'Braunschweig',
    kicker: 'The city inside the Oker',
    text: 'Arms of the river Oker ring the old town, leaving a green belt of banks and parks around it. The TU campus lies just to the north.',
    facts: [['State', 'Lower Saxony'], ['Nickname', 'The Lion City']],
  },
  schloss: {
    title: 'Schloss',
    kicker: 'Residence palace on the Schlossplatz',
    text: 'The former palace of the Dukes of Brunswick. The war-damaged building was demolished, and its front was reconstructed and handed over to the city in 2007. On the roof the city goddess Brunonia drives a four-horse chariot.',
    facts: [['Rebuilt', '2007'], ['Quadriga returned', '2008']],
  },
  rathaus: {
    title: 'Rathaus',
    kicker: 'Neo-Gothic town hall',
    text: 'Built to a design by Ludwig Winter, with pointed windows, a steep roofline and a tall tower looking over the old town.',
    facts: [['Built', '1894–1900'], ['Tower', '61 m']],
  },
  burgplatz: {
    title: 'Burgplatz & Dom',
    kicker: 'The heart of Henry the Lion’s Braunschweig',
    text: 'The Brunswick Lion stands between Dankwarderode Castle and the Cathedral of St. Blasii, where Henry the Lion is buried. The lion on the square is a replica; the original is kept inside the castle.',
    facts: [['Lion cast', 'around 1166'], ['Cathedral founded', '1173'], ['Castle rebuilt', '1887–1906']],
  },
  tu: {
    title: 'TU Braunschweig',
    kicker: 'The Altgebäude, historic main building',
    text: 'The university traces its roots to the Collegium Carolinum and is regarded as Germany’s oldest university of technology.',
    facts: [['Roots', '1745'], ['Main building occupied', '1877']],
  },
};

const FLIGHT = 3200;   // ms to reach a stop during the tour
const DWELL = 9000;    // ms spent circling it

export function createGuide({ places, flyTo, controls }) {
  const $ = (id) => document.getElementById(id);
  const card = $('card');
  let step = -1;          // index of the tour stop, -1 when not touring
  let clock = 0;
  let current = null;

  function show(place) {
    current = place;
    const info = CARDS[place.card];
    $('card-title').textContent = info.title;
    $('card-kicker').textContent = info.kicker;
    $('card-text').textContent = info.text;
    $('card-facts').replaceChildren(...info.facts.flatMap(([key, value]) => {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = key;
      dd.textContent = value;
      return [dt, dd];
    }));
    card.hidden = false;
    document.body.classList.add('reading');
  }

  function hide() {
    card.hidden = true;
    current = null;
    document.body.classList.remove('reading');
  }

  function setTouring(on) {
    $('tour').textContent = on ? 'Stop tour' : '▶ Guided tour';
    $('tour-controls').hidden = !on;
    document.body.classList.toggle('touring', on);
    controls.autoRotate = false;
  }

  function stop() {
    if (step < 0) return;
    step = -1;
    setTouring(false);
  }

  function go(index) {
    step = (index + places.length) % places.length;
    clock = 0;
    controls.autoRotate = false;
    $('progress').textContent = `${step + 1} / ${places.length}`;
    $('bar').style.width = '0';
    show(places[step]);
    flyTo(places[step], false, FLIGHT);
  }

  function visit(place) {
    stop();
    flyTo(place);
    show(place);
  }

  // Called every frame with the seconds elapsed.
  function update(seconds) {
    if (step < 0) return;
    clock += seconds * 1000;
    controls.autoRotate = clock > FLIGHT;
    $('bar').style.width = `${Math.min(100, Math.max(0, (clock - FLIGHT) / DWELL * 100))}%`;
    if (clock < FLIGHT + DWELL) return;
    if (step === places.length - 1) {   // finish where the tour began
      stop();
      hide();
      flyTo(places[0], false, FLIGHT);
    } else {
      go(step + 1);
    }
  }

  controls.autoRotateSpeed = 0.5;
  controls.addEventListener('start', stop);     // touching the city hands control back
  $('tour').onclick = () => {
    if (step < 0) { setTouring(true); go(0); } else { stop(); }
  };
  $('previous').onclick = () => go(step - 1);
  $('next').onclick = () => go(step + 1);
  $('close').onclick = () => { stop(); hide(); };
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { stop(); hide(); }
    if (step >= 0 && event.key === 'ArrowRight' && event.target.type !== 'range') go(step + 1);
    if (step >= 0 && event.key === 'ArrowLeft' && event.target.type !== 'range') go(step - 1);
  });

  return { visit, update, hide, stop, get current() { return current; } };
}
