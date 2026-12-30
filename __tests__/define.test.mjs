import test from 'ava';
import { parseLines } from '../txt2bas/index.mjs';
import { file2bas, file2txt, formatText, line2txt, tokens } from '../index.mjs';
import { replaceDefines } from '../txt2bas/transform.mjs';

const getSource = () => `#autoline 10
#define LAND=%129
print at 0,0;#LAND`;

test('basic define', (t) => {
  let src = getSource();

  const res = parseLines(src);
  const res2 = replaceDefines(res.statements, res.defines);

  t.is(res2.pop().tokens.pop().name, 'LITERAL_NUMBER');
});

test('basic define with transform', (t) => {
  let src = getSource();

  const res = file2bas(src, { defines: true });

  const txt = file2txt(res);
  t.is(txt.includes('%129'), true);
});

test('basic define with int transform', (t) => {
  let src = `#autoline 10
#define POINTER=127
% SPRITE AT (#POINTER,1)`;

  const res = file2bas(src, { defines: true, includeHeader: false });

  t.is(res.includes(0x0e), false);
});

test('keep directives', (t) => {
  const src = `#define X=0
#program foo

10 run AT 3
20 PROC loadAssets()`;

  const res = formatText(src);
  t.is(src.replace(/run/, 'RUN'), res);
});

test('mixed case', (t) => {
  const src = `#autoline 10
#define spriteNumber=1
PRINT %#spriteNumber`;

  const res = file2bas(src, { defines: true });

  const txt = file2txt(res);
  t.is(txt.includes('PRINT %1'), true);
  t.is(res.slice(-2)[0], 0x31);
  t.not(res.slice(-2)[0], 0x00);
});

test('contains keyword', (t) => {
  const src = `#autoline 10
#define BANKSPR=1
PRINT #BANKSPR`;

  const res = file2bas(src, { defines: true });

  const txt = file2txt(res);
  t.is(txt.includes('PRINT 1'), true);
});

test('allow underscores', (t) => {
  const src = `#autoline 10
#define BANK_SPR=1
PRINT #BANK_SPR`;

  const res = file2bas(src, { defines: true });

  const txt = file2txt(res);
  t.is(txt.includes('PRINT 1'), true);
});

test('with mixed code', (t) => {
  const src = `#autoline 10
#define KEYBOARD=1
#define DEVICE=1
%p(#DEVICE)=#KEYBOARD`;

  const res = file2bas(src, { defines: true });

  const txt = file2txt(res);
  t.is(txt.includes('%p(1)=1'), true);
});

test('allows # in code lines', (t) => {
  const src = `10 PRINT #7;"ok"`;
  const res = file2bas(src, { defines: true });

  const txt = file2txt(res);
  t.is(txt.includes('10 PRINT #7'), true);
});

test('expands defines in every bank split and regenerates the bytes', (t) => {
  const code = `10 %a=%#TEST
15 %b=%#TEST+#TEST
20 PRINT %a, #TEST, %a+a, %b`;
  const src = `#program demo
#define TEST=65536-(10*1024)
#autostart 1
${code}
#bankfile RemyTest.bnk
${code}
#bank 4
${code}`;
  const expected = file2bas(code.replace(/#TEST/g, '65536-(10*1024)'), {
    includeHeader: false,
    validate: false,
  });
  const res = tokens(src, { defines: true, validate: false });

  t.deepEqual(
    res.bankSplits.map((bank) => bank.filename),
    ['RemyTest.bnk', 'demo-4.bnk']
  );
  for (const bank of res.bankSplits) {
    t.deepEqual(bank.bytes, expected);
    t.false(line2txt(bank.bytes).includes('#TEST'));
    t.false(
      bank.statements.some((statement) =>
        statement.tokens.some((token) => token.value === '#TEST')
      )
    );
  }
  t.deepEqual(
    file2bas(src, { defines: true, includeHeader: false, validate: false }),
    expected
  );
});

test('preserves bank defines when substitution is disabled', (t) => {
  const src = '#define TEST=1\n#bankfile test.bnk\n10 PRINT #TEST';
  const res = tokens(src, { defines: false, validate: false });
  t.true(line2txt(res.bankSplits[0].bytes).includes('#TEST'));
});

test('enforces the bank line length after define expansion', (t) => {
  const src = `#define LONG="${'a'.repeat(255)}"
#bankfile test.bnk
10 PRINT #LONG`;
  t.throws(() => tokens(src, { defines: true, validate: false }), {
    message: /Tokenised line length of 256 bytes exceeded.*line #10/,
  });
});
