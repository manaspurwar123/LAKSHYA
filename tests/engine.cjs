const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const root = path.join(__dirname, '..');
let checked = 0;
function scan(dir) {
  for (const e of fs.readdirSync(dir, {withFileTypes:true})) {
    const p=path.join(dir,e.name);
    if(e.isDirectory()) scan(p);
    else if(/\.tsx?$/.test(e.name)) {
      const r=ts.transpileModule(fs.readFileSync(p,'utf8'),{fileName:p,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true});
      const errors=r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error);
      assert.equal(errors.length,0,`${p}: ${errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText,'\n')).join('\n')}`);
      checked++;
    }
  }
}
scan(path.join(root,'src'));
const code=ts.transpileModule(fs.readFileSync(path.join(root,'src/engine/scoring.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const m={exports:{}};new Function('module','exports','require',code)(m,m.exports,require);
const {isAnswerCorrect}=m.exports;
assert.equal(isAnswerCorrect({type:'MCQ',correctAnswer:'B'},'b'),true);
assert.equal(isAnswerCorrect({type:'MCQ',correctAnswer:'B'},'A'),false);
assert.equal(isAnswerCorrect({type:'MSQ',correctAnswer:'A,C'},'C,A'),true);
assert.equal(isAnswerCorrect({type:'MSQ',correctAnswer:'A,C'},'A'),false);
assert.equal(isAnswerCorrect({type:'NAT',correctAnswer:'4.5'},'4.505'),true);
assert.equal(isAnswerCorrect({type:'NAT',correctAnswer:'4.5',numericRange:{min:4,max:5}},'5.1'),false);
assert.equal(isAnswerCorrect({type:'MCQ',correctAnswer:''},'A'),false);
console.log(`Syntax checked ${checked} source files; 7 answer-check assertions passed.`);
