-- Inkling: starter data. The words match src/data/words.json; a test checks that they stay the same.

insert into themes (id, name, sort_order) values
  ('animals', 'Animals', 1),
  ('food', 'Food', 2),
  ('ocean', 'Ocean', 3),
  ('space', 'Space', 4),
  ('sports', 'Sports', 5),
  ('music', 'Music', 6),
  ('nature', 'Nature', 7),
  ('travel', 'Travel', 8);

insert into grid_sizes (id, name, size, word_count) values
  ('s', 'Small', 10, 8),
  ('m', 'Medium', 12, 12),
  ('l', 'Large', 15, 18);

insert into avatars (id, label, file, sort_order) values
  ('cap', 'Green cap', 'avatars/cap.png', 1),
  ('curls', 'Curly hair', 'avatars/curls.png', 2),
  ('bun', 'Hair in a bun', 'avatars/bun.png', 3),
  ('specs', 'Glasses and beard', 'avatars/specs.png', 4),
  ('phones', 'Headphones', 'avatars/phones.png', 5),
  ('scarf', 'Teal headscarf', 'avatars/scarf.png', 6),
  ('beanie', 'Yellow beanie', 'avatars/beanie.png', 7),
  ('waves', 'Long red hair', 'avatars/waves.png', 8);

insert into player_colors (slot, name, hex, text_hex) values
  (0, 'Ketchup red', '#d92818', '#ffffff'),
  (1, 'Yellow', '#ffe600', '#151515'),
  (2, 'Green', '#3df06a', '#151515'),
  (3, 'Blue', '#46c2ff', '#151515'),
  (4, 'Pink', '#ff7ad1', '#151515'),
  (5, 'Orange', '#ffa02e', '#151515'),
  (6, 'Purple', '#bd93ff', '#151515'),
  (7, 'Turquoise', '#35e3cf', '#151515');

insert into words (theme_id, text) select 'animals', unnest(array[
  'TIGER', 'OTTER', 'PANDA', 'ZEBRA', 'CAMEL', 'HORSE', 'KOALA', 'RABBIT', 'FALCON',
  'LIZARD', 'MONKEY', 'TURTLE', 'BEAVER', 'GIRAFFE', 'PENGUIN', 'DOLPHIN', 'GOOSE', 'LLAMA']);
insert into words (theme_id, text) select 'food', unnest(array[
  'BREAD', 'MANGO', 'PASTA', 'OLIVE', 'CHEESE', 'TOMATO', 'PEPPER', 'WAFFLE', 'COOKIE',
  'NOODLE', 'CARROT', 'BANANA', 'MUFFIN', 'PICKLE', 'HONEY', 'SALAD', 'CURRY', 'LEMON']);
insert into words (theme_id, text) select 'ocean', unnest(array[
  'CORAL', 'WHALE', 'SQUID', 'SHELL', 'LAGOON', 'ANCHOR', 'SHRIMP', 'PLANKTON', 'OYSTER',
  'TIDE', 'URCHIN', 'DOLPHIN', 'SEAWEED', 'REEF', 'WAVE', 'ISLAND', 'SAILOR', 'TURTLE']);
insert into words (theme_id, text) select 'space', unnest(array[
  'COMET', 'ORBIT', 'SOLAR', 'LUNAR', 'PLANET', 'ROCKET', 'GALAXY', 'SATURN', 'NEBULA',
  'METEOR', 'CRATER', 'ECLIPSE', 'GRAVITY', 'STAR', 'VENUS', 'COSMOS', 'PROBE', 'DUST']);
insert into words (theme_id, text) select 'sports', unnest(array[
  'RUGBY', 'SERVE', 'RELAY', 'SCORE', 'TENNIS', 'SOCCER', 'HOCKEY', 'SPRINT', 'REFEREE',
  'TROPHY', 'BOXING', 'KARATE', 'GOLF', 'SKATE', 'JERSEY', 'COACH', 'VAULT', 'PADDLE']);
insert into words (theme_id, text) select 'music', unnest(array[
  'PIANO', 'CHORD', 'TEMPO', 'DRUMS', 'GUITAR', 'VIOLIN', 'MELODY', 'RHYTHM', 'CHORUS',
  'TRUMPET', 'BALLAD', 'CELLO', 'FLUTE', 'SINGER', 'OCTAVE', 'LYRIC', 'BANJO', 'TUNE']);
insert into words (theme_id, text) select 'nature', unnest(array[
  'RIVER', 'MAPLE', 'STORM', 'CLIFF', 'FOREST', 'MEADOW', 'CANYON', 'BREEZE', 'PEBBLE',
  'VALLEY', 'GLACIER', 'THUNDER', 'FERN', 'MOSS', 'ORCHID', 'DESERT', 'CREEK', 'POND']);
insert into words (theme_id, text) select 'travel', unnest(array[
  'HOTEL', 'TRAIN', 'BEACH', 'ROUTE', 'TICKET', 'PASSPORT', 'AIRPORT', 'LUGGAGE', 'CAMERA',
  'HARBOR', 'FERRY', 'MUSEUM', 'GUIDE', 'CABIN', 'TAXI', 'VOYAGE', 'HOSTEL', 'COMPASS']);
