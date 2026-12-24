import test from 'node:test';
import assert from 'node:assert/strict';
import { decodificarToken, buscar, normalizar } from '../tools/usco-datos.mjs';

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64')
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (payload) => ['cab', b64url(payload), 'firma'].join('.');

test('decodificarToken lee el payload del JWT', () => {
  const t = decodificarToken(jwt({ personaNombre: 'Ana', personaCodigo: '2026123', ñ: 'á' }));
  assert.equal(t.personaNombre, 'Ana');
  assert.equal(t.personaCodigo, '2026123');
  assert.equal(t.ñ, 'á'); // soporta UTF-8
});

test('buscar encuentra claves por patrón, en objetos anidados', () => {
  const registro = {
    personaIdentificacion: '123',
    extra: { numeroDocumento: '456', nombre: 'x' },
    programa: { nombrePrograma: 'Ingeniería de Software' },
  };
  assert.deepEqual(buscar(registro, /identific|document/i), {
    personaIdentificacion: '123', numeroDocumento: '456',
  });
  assert.deepEqual(buscar(registro, /programa/i), { nombrePrograma: 'Ingeniería de Software' });
});

test('normalizar arma nombre, identificación (tipo + número) y programa', () => {
  const token = { personaNombre: 'Jesus David', personaApellido: 'Forero Sanchez',
    personaCodigo: 190762, personaEmail: 'u20261244375@usco.edu.co' };
  const registros = {
    'persona/obtener-persona-codigo/190762': [{
      codigo: 190762, tipoDocumento: 5, documento: 'CC', identificacion: '1075796251',
      uaaNombre: 'NEIVA - INGENIERÍA DE SOFTWARE',
    }],
  };
  const d = normalizar(token, registros);
  assert.equal(d.nombre, 'Jesus David Forero Sanchez');
  assert.equal(d.identificacion, 'CC 1075796251'); // no toma tipoDocumento (5)
  assert.equal(d.codigoMatricula, '20261244375');   // del correo, no el id interno
  assert.equal(d.programa, 'NEIVA - INGENIERÍA DE SOFTWARE');
});
