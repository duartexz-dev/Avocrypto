import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../js/api/coingecko.js', import.meta.url), 'utf8');

class FakeElement {
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
    this.className = '';
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.value = '';
    this._textContent = '';
    this.isContentEditable = false;
  }

  set textContent(value) {
    this._textContent = String(value ?? '');
    this.children = [];
  }

  get textContent() {
    return this._textContent + this.children.map((child) => child.textContent).join('');
  }

  append(...nodes) {
    for (const node of nodes) this.children.push(node);
  }

  replaceChildren(...nodes) {
    this.children = [];
    this._textContent = '';
    this.append(...nodes);
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(name, callback) {
    this.listeners.set(name, callback);
  }

  querySelector(selector) {
    if (selector === 'span') {
      return this.children.find((child) => child.tagName === 'SPAN') ?? null;
    }
    return null;
  }

  get lastElementChild() {
    return this.children.at(-1) ?? null;
  }

  get firstElementChild() {
    return this.children[0] ?? null;
  }

  focus() {}
}

const validCoin = {
  name: 'Bitcoin',
  symbol: 'btc',
  image: 'https://assets.coingecko.com/coins/images/1/large/bitcoin.png',
  current_price: 50000,
  market_cap: 1000000,
  price_change_percentage_24h: 1.25
};

function response(data, { ok = true, status = 200, jsonError = false } = {}) {
  return {
    ok,
    status,
    async json() {
      if (jsonError) throw new Error('invalid json');
      return data;
    }
  };
}

async function createHarness() {
  const ids = [
    'rankingtop3', 'ranking100', 'ResultSearch', 'cryptoSearch',
    'currencyToggle', 'marketStatus', 'marketStatusText'
  ];
  const elements = new Map(ids.map((id) => [id, new FakeElement(id === 'cryptoSearch' ? 'input' : 'div')]));
  elements.get('currencyToggle').append(new FakeElement('span'));
  elements.get('marketStatus').setAttribute('data-state', 'source');

  let queuedResponses = [];
  const validList = [validCoin, { ...validCoin, name: 'Ether' }, { ...validCoin, name: 'Solana' }];
  const document = {
    getElementById(id) {
      return elements.get(id) ?? null;
    },
    createElement(tagName) {
      return new FakeElement(tagName);
    },
    querySelectorAll() {
      return [];
    },
    addEventListener() {}
  };
  class FakeHTMLElement extends FakeElement {}
  const context = {
    document,
    HTMLElement: FakeHTMLElement,
    URL,
    Intl,
    console: { warn() {}, error() {} },
    localStorage: { getItem() { return null; }, setItem() {} },
    fetch: async () => queuedResponses.shift() ?? response(validList),
    encodeURIComponent
  };

  vm.runInNewContext(source, context, { filename: 'coingecko.js' });
  await new Promise((resolve) => setImmediate(resolve));

  return {
    context,
    elements,
    setResponses(...items) {
      queuedResponses = items;
    }
  };
}

test('rankingTop3 exibe erro acessível quando a API responde com HTTP não aprovado', async () => {
  const h = await createHarness();
  h.setResponses(response(null, { ok: false, status: 429 }));
  await h.context.rankingTop3();

  const container = h.elements.get('rankingtop3');
  assert.equal(container.getAttribute('aria-busy'), 'false');
  assert.match(container.children[0].className, /error-state/);
  assert.equal(container.children[0].getAttribute('role'), 'alert');
  assert.equal(h.elements.get('marketStatus').getAttribute('data-state'), 'error');
});

test('rankingTop100 rejeita uma resposta que não contém uma lista', async () => {
  const h = await createHarness();
  h.setResponses(response({ coins: [] }));
  await h.context.rankingTop100();

  const container = h.elements.get('ranking100');
  assert.equal(container.getAttribute('aria-busy'), 'false');
  assert.match(container.children[0].className, /error-state/);
  assert.equal(container.children[0].getAttribute('role'), 'alert');
});

test('buscarBitcoin trata estrutura incompleta e encerra o estado de carregamento', async () => {
  const h = await createHarness();
  h.elements.get('cryptoSearch').value = 'bitcoin';
  h.setResponses(response({ id: 'bitcoin', name: 'Bitcoin', symbol: 'btc', market_data: {} }));
  await h.context.buscarBitcoin();

  const container = h.elements.get('ResultSearch');
  assert.equal(container.getAttribute('aria-busy'), 'false');
  assert.match(container.children[0].className, /error-state/);
  assert.equal(container.children[0].getAttribute('role'), 'alert');
});

test('buscarBitcoin renderiza o resultado quando os dados mínimos estão presentes', async () => {
  const h = await createHarness();
  h.elements.get('cryptoSearch').value = 'bitcoin';
  h.setResponses(response({
    id: 'bitcoin',
    name: 'Bitcoin',
    symbol: 'btc',
    image: { small: 'https://assets.coingecko.com/coins/images/1/small/bitcoin.png' },
    market_data: {
      current_price: { brl: 300000 },
      market_cap: { brl: 1000000 },
      total_volume: { brl: 50000 },
      high_24h: { brl: 310000 },
      low_24h: { brl: 290000 },
      price_change_percentage_24h: 2
    }
  }));
  await h.context.buscarBitcoin();

  const container = h.elements.get('ResultSearch');
  assert.equal(container.getAttribute('aria-busy'), 'false');
  assert.equal(container.children.length, 1);
  assert.match(container.textContent, /Bitcoin/);
  assert.equal(h.elements.get('marketStatus').getAttribute('data-state'), 'success');
});

test('rankingTop3 trata falha de rede sem deixar o carregamento ativo', async () => {
  const h = await createHarness();
  h.setResponses(Promise.reject(new Error('network unavailable')));
  await h.context.rankingTop3();

  const container = h.elements.get('rankingtop3');
  assert.equal(container.getAttribute('aria-busy'), 'false');
  assert.match(container.children[0].className, /error-state/);
  assert.equal(h.elements.get('marketStatus').getAttribute('data-state'), 'error');
});

test('rankingTop100 trata JSON inválido retornado pela API', async () => {
  const h = await createHarness();
  h.setResponses(response(null, { jsonError: true }));
  await h.context.rankingTop100();

  const container = h.elements.get('ranking100');
  assert.equal(container.getAttribute('aria-busy'), 'false');
  assert.match(container.children[0].className, /error-state/);
});

test('rankingTop3 renderiza os cards e finaliza o estado de sucesso', async () => {
  const h = await createHarness();
  h.setResponses(response([validCoin, { ...validCoin, name: 'Ether' }, { ...validCoin, name: 'Solana' }]));
  await h.context.rankingTop3();

  const container = h.elements.get('rankingtop3');
  assert.equal(container.getAttribute('aria-busy'), 'false');
  assert.equal(container.children.length, 3);
  assert.match(container.textContent, /Bitcoin/);
  assert.equal(h.elements.get('marketStatus').getAttribute('data-state'), 'success');
});
