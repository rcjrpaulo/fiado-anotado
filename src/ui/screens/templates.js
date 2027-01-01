// The three ready-made texts, which the person can write in their own way.
import { h } from '../kit/dom.js';
import { button, field, form, toast } from '../kit/widgets.js';
import { MAX_TEMPLATE, TEMPLATES, harshWords } from '../../domain/messages.js';
import { save, screen } from './shared.js';

const WORDS = [
  ['{nome}', 'primeiro nome do cliente'],
  ['{valor}', 'valor lembrado ou recebido'],
  ['{vencimento}', 'data combinada'],
  ['{saldo}', 'tudo o que ainda está em aberto'],
  ['{pix}', 'código Pix copia e cola'],
  ['{loja}', 'nome da loja'],
  ['{dados}', 'CPF ou CNPJ e endereço da loja'],
];

export function templatesScreen(context) {
  const { templates } = context.store.get();
  const submit = values => {
    if (!save(context, state => (state.templates = values))) return;
    const harsh = harshWords(Object.values(values).join('\n'));
    toast(
      harsh.length
        ? `Salvo. Cuidado com: ${harsh.join(', ')}. Pode soar como ameaça ou constrangimento.`
        : 'Textos salvos.'
    );
    context.render();
  };
  return screen(
    'Textos prontos',
    h(
      'section',
      { class: 'card' },
      h('h2', null, 'Como funciona'),
      h('p', null, 'As palavras entre chaves são trocadas na hora:'),
      h(
        'ul',
        { class: 'words' },
        WORDS.map(([word, meaning]) => h('li', null, h('code', null, word), ` ${meaning}`))
      ),
      h('p', null, 'Quando falta a informação (sem Pix cadastrado, por exemplo), a linha inteira não vai.'),
      h('p', null, 'Escreva com gentileza: a lei proíbe ameaçar ou constranger quem deve (CDC, art. 42).')
    ),
    form(
      { class: 'card', onsubmit: submit },
      Object.entries(TEMPLATES).map(([kind, { label }]) =>
        field({ label, name: kind, kind: 'multiline', rows: 9, maxlength: MAX_TEMPLATE, value: templates[kind] })
      ),
      h('p', { class: 'hint' }, 'Deixe em branco para voltar ao texto original.'),
      button('Salvar textos', null, { kind: 'primary', type: 'submit' })
    )
  );
}
