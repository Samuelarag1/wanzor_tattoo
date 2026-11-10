import * as migration_20261110_072832_initial from './20261110_072832_initial';

export const migrations = [
  {
    up: migration_20261110_072832_initial.up,
    down: migration_20261110_072832_initial.down,
    name: '20261110_072832_initial'
  },
];
