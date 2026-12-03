/* ============================================================
   pieces.js — starter library. Public-domain tunes and original exercises,
   arranged for this app. Written in concert pitch; each part is transposed on the page.
   ============================================================ */
const STARTER_PIECES = [
  {
    id: 'bb-scale', title: 'Concert B♭ scale', composer: 'Band warm-up', level: 'Warm-up', tempo: 80, time: [4, 4], fifths: -2,
    blurb: 'One octave up and down in half notes, then quarters. Every part plays in unison.',
    parts: (() => {
      const up = ['bb', 'c', 'd', 'eb', 'f', 'g', 'a', 'bb'];
      const line = (oct) => {
        const n = up.map((s, i) => s + (oct + (i > 0 && i < 8 && 'cdefga'.includes(s[0]) && s !== 'bb' ? 1 : 0) + (i === 7 ? 1 : 0)));
        const down = n.slice(0, 7).reverse();
        return n.map(x => x + '/h').join(' ') + ' ' + down.map(x => x + '/h').join(' ') + ' r/h ' +
          n.map(x => x + '/q').join(' ') + ' ' + down.map(x => x + '/q').join(' ') + ' r/q ' + n[0] + '/w';
      };
      return [
        { name: 'Flute', notes: line(4) },
        { name: 'Clarinet in B♭', notes: line(3) },
        { name: 'Alto Saxophone', notes: line(3) },
        { name: 'Trumpet in B♭', notes: line(3) },
        { name: 'Trombone', notes: line(2) },
        { name: 'Tuba', notes: line(1) },
      ];
    })(),
  },
  {
    id: 'ode-to-joy', title: 'Ode to Joy', composer: 'Ludwig van Beethoven', level: 'Beginner', tempo: 100, time: [4, 4], fifths: -2,
    blurb: 'The theme from the Ninth Symphony for a three-part band.',
    parts: [
      {
        name: 'Trumpet in B♭', notes:
          'd4/q d4/q eb4/q f4/q | f4/q eb4/q d4/q c4/q | bb3/q bb3/q c4/q d4/q | d4/q. c4/e c4/h | ' +
          'd4/q d4/q eb4/q f4/q | f4/q eb4/q d4/q c4/q | bb3/q bb3/q c4/q d4/q | c4/q. bb3/e bb3/h | ' +
          'c4/q c4/q d4/q bb3/q | c4/q d4/e eb4/e d4/q bb3/q | c4/q d4/e eb4/e d4/q c4/q | bb3/q c4/q f3/h | ' +
          'd4/q d4/q eb4/q f4/q | f4/q eb4/q d4/q c4/q | bb3/q bb3/q c4/q d4/q | c4/q. bb3/e bb3/h',
      },
      {
        name: 'Alto Saxophone', notes:
          'bb3/q bb3/q c4/q d4/q | d4/q c4/q bb3/q a3/q | f3/q f3/q a3/q bb3/q | bb3/q. a3/e a3/h | ' +
          'bb3/q bb3/q c4/q d4/q | d4/q c4/q bb3/q a3/q | f3/q f3/q a3/q bb3/q | a3/q. f3/e f3/h | ' +
          'a3/q a3/q bb3/q f3/q | a3/q bb3/q bb3/q f3/q | a3/q bb3/q bb3/q a3/q | g3/q a3/q f3/h | ' +
          'bb3/q bb3/q c4/q d4/q | d4/q c4/q bb3/q a3/q | f3/q f3/q a3/q bb3/q | a3/q. f3/e f3/h',
      },
      {
        name: 'Trombone', notes:
          'bb2/h bb2/h | f2/h f2/h | bb2/h f2/h | bb2/h f2/h | bb2/h bb2/h | f2/h f2/h | bb2/h f2/h | f2/h bb2/h | ' +
          'f2/h bb2/h | f2/h bb2/h | f2/h bb2/q f2/q | g2/q f2/q f2/h | bb2/h bb2/h | f2/h f2/h | bb2/h f2/h | f2/h bb2/h',
      },
    ],
  },
  {
    id: 'frere-jacques', title: 'Frère Jacques', composer: 'Traditional round', level: 'Beginner', tempo: 108, time: [4, 4], fifths: -1,
    blurb: 'A three-voice round. Each part enters two bars after the last, so you have to hold your own line.',
    parts: (() => {
      const tune = (o) => {
        const n = (s, up) => s + (o + (up || 0));
        const A = `${n('f')}/q ${n('g')}/q ${n('a')}/q ${n('f')}/q `;
        const B = `${n('a')}/q ${n('bb')}/q ${n('c', 1)}/h `;
        const C = `${n('c', 1)}/e ${n('d', 1)}/e ${n('c', 1)}/e ${n('bb')}/e ${n('a')}/q ${n('f')}/q `;
        const D = `${n('f')}/q ${n('c')}/q ${n('f')}/h `;
        return A + A + B + B + C + C + D + D;
      };
      const rest2 = 'r/w r/w ';
      return [
        { name: 'Flute', notes: tune(4) + tune(4) + 'r/w r/w r/w r/w' },
        { name: 'Clarinet in B♭', notes: rest2 + tune(4) + tune(4) + 'r/w r/w' },
        { name: 'Trombone', notes: rest2 + rest2 + tune(3) + tune(3) },
      ];
    })(),
  },
  {
    id: 'amazing-grace', title: 'Amazing Grace', composer: 'Traditional, arr. for trio', level: 'Easy', tempo: 84, time: [3, 4], fifths: -1, pickup: 12,
    blurb: 'Three-four time with a pick-up note. Listen for the long notes: hold them for full value.',
    parts: [
      {
        name: 'Alto Saxophone', notes:
          'c4/q | f4/h a4/e f4/e | a4/h g4/q | f4/h d4/q | c4/h c4/q | f4/h a4/e f4/e | a4/h g4/q | c5/h. | c5/h a4/q | ' +
          'c5/q. a4/e c5/e a4/e | f4/h c4/q | d4/q. f4/e f4/e d4/e | c4/h c4/q | f4/h a4/e f4/e | a4/h g4/q | f4/h.~ | f4/h',
      },
      {
        name: 'Trumpet in B♭', notes:
          'r/q | a3/h c4/q | f4/h e4/q | d4/h bb3/q | a3/h a3/q | a3/h c4/q | f4/h e4/q | e4/h. | f4/h f4/q | ' +
          'f4/h f4/q | c4/h a3/q | bb3/h bb3/q | a3/h a3/q | a3/h c4/q | f4/h e4/q | c4/h.~ | c4/h',
      },
      {
        name: 'Tuba', notes:
          'r/q | f2/h. | f2/h c2/q | bb1/h. | f2/h. | f2/h. | f2/h c2/q | c2/h. | f2/h. | ' +
          'f2/h. | f2/h. | bb1/h. | f2/h. | f2/h. | c2/h. | f2/h.~ | f2/h',
      },
    ],
  },
  {
    id: 'saints', title: 'When the Saints Go Marching In', composer: 'Traditional, arr. for small band', level: 'Easy', tempo: 132, time: [4, 4], fifths: -1,
    blurb: 'Rests on beat one and tied notes over the barline. Count the rests as carefully as the notes.',
    parts: [
      {
        name: 'Trumpet in B♭', notes:
          'r/q f4/q a4/q bb4/q | c5/w~ | c5/q f4/q a4/q bb4/q | c5/w~ | c5/q f4/q a4/q bb4/q | c5/h a4/h | f4/h a4/h | g4/w~ | ' +
          'g4/q a4/q a4/q g4/q | f4/h. f4/q | a4/h c5/h | c5/q bb4/h.~ | bb4/q a4/q bb4/q c5/q | a4/h f4/h | g4/h g4/h | f4/w',
      },
      {
        name: 'Tenor Saxophone', notes:
          'r/w | r/q a3/q c4/q d4/q | f4/w | r/q a3/q c4/q d4/q | f4/w | a4/h f4/h | c4/h f4/h | e4/w~ | ' +
          'e4/q f4/q f4/q e4/q | c4/h. c4/q | f4/h a4/h | a4/q f4/h.~ | f4/q f4/q f4/q a4/q | f4/h c4/h | e4/h e4/h | c4/w',
      },
      {
        name: 'Trombone', notes:
          'r/w | f3/q r/q c3/q r/q | f3/q r/q c3/q r/q | f3/q r/q c3/q r/q | f3/q r/q c3/q r/q | f3/h f3/h | f3/h d3/h | c3/q g3/q e3/q c3/q | ' +
          'c3/h c3/h | f3/q a3/q c4/q a3/q | f3/h eb3/h | d3/h bb2/h | bb2/h b2/h | c3/h d3/h | c3/h c3/h | f3/q c3/q f2/h',
      },
      {
        name: 'Double Bass', notes:
          'r/w | f2/q a2/q c3/q a2/q | f2/q a2/q c3/q a2/q | f2/q a2/q c3/q a2/q | f2/q a2/q c3/q a2/q | f2/q a2/q c3/q a2/q | f2/q a2/q d3/q a2/q | c3/q e2/q g2/q c3/q | ' +
          'c3/q bb2/q g2/q e2/q | f2/q a2/q c3/q a2/q | f2/q a2/q eb3/q c3/q | bb2/q d3/q f3/q d3/q | bb2/q bb2/q b2/q b2/q | c3/q c3/q d3/q d3/q | c3/q g2/q c3/q e2/q | f2/q c2/q f2/h',
      },
    ],
  },
  {
    id: 'downstairs-blues', title: 'Downstairs Blues', composer: 'Original riff blues in B♭', level: 'Intermediate', tempo: 120, time: [4, 4], fifths: -2, swing: true,
    blurb: 'A twelve-bar riff blues for stage band, written for this app. Turn on Swing in the practice settings.',
    parts: (() => {
      const riffI = 'r/e bb3/e d4/e f4/e g4/q f4/e d4/e~ | d4/h r/h | ';
      const riffI2 = 'r/e bb3/e d4/e f4/e g4/q f4/e ab4/e~ | ab4/h r/h | ';
      const riffIV = 'r/e bb3/e db4/e eb4/e g4/q eb4/e db4/e~ | db4/h r/h | ';
      const turn = 'r/e c4/e eb4/e f4/e a4/q f4/q | r/e bb3/e db4/e eb4/e g4/q eb4/q | bb3/q d4/e f4/e~ f4/h | r/q f4/q e4/q eb4/q | ';
      const head = riffI + riffI2 + riffIV + riffI + turn;
      const harm = (s) => s; // second horn plays a third/sixth below, written out
      const riffIb = 'r/e f3/e bb3/e d4/e eb4/q d4/e bb3/e~ | bb3/h r/h | ';
      const riffI2b = 'r/e f3/e bb3/e d4/e eb4/q d4/e f4/e~ | f4/h r/h | ';
      const riffIVb = 'r/e g3/e bb3/e db4/e eb4/q db4/e bb3/e~ | bb3/h r/h | ';
      const turnb = 'r/e a3/e c4/e eb4/e f4/q eb4/q | r/e g3/e bb3/e db4/e eb4/q db4/q | f3/q bb3/e d4/e~ d4/h | r/q d4/q db4/q c4/q | ';
      const head2 = riffIb + riffI2b + riffIVb + riffIb + turnb;
      const bassChorus =
        'bb2/q d3/q f3/q g3/q | ab3/q g3/q f3/q d3/q | bb2/q d3/q f3/q g3/q | ab3/q f3/q d3/q bb2/q | ' +
        'eb3/q g3/q bb3/q c4/q | db4/q bb3/q g3/q eb3/q | bb2/q d3/q f3/q g3/q | ab3/q g3/q f3/q d3/q | ' +
        'f3/q a3/q c4/q a3/q | eb3/q g3/q bb3/q g3/q | bb2/q d3/q f3/q d3/q | f3/q eb3/q d3/q c3/q | ';
      const tbnChorus =
        'ab3/q. ab3/e r/h | ab3/q. ab3/e r/h | ab3/q. ab3/e r/h | ab3/q. ab3/e r/q ab3/q | ' +
        'g3/q. g3/e r/h | g3/q. g3/e r/h | ab3/q. ab3/e r/h | ab3/q. ab3/e r/h | ' +
        'a3/q. a3/e r/h | g3/q. g3/e r/h | ab3/q. ab3/e r/h | a3/q. a3/e r/h | ';
      return [
        { name: 'Trumpet in B♭', notes: head + head.replace(/ r\/q f4\/q e4\/q eb4\/q \| $/, ' r/w | ') + 'bb4/w' },
        { name: 'Alto Saxophone', notes: harm(head2) + head2.replace(/ r\/q d4\/q db4\/q c4\/q \| $/, ' r/w | ') + 'f4/w' },
        { name: 'Trombone', notes: tbnChorus + tbnChorus + 'ab3/w' },
        { name: 'Double Bass', notes: bassChorus + bassChorus + 'bb2/w' },
      ];
    })(),
  },
];
