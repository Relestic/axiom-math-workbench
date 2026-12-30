import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({entryPoints:["src/pages/maps/studyPlan.ts"],bundle:true,platform:"node",format:"esm",write:false});
const {studyPlan,parseChoice}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].contents).toString("base64"));
const units=["a","b"].map(id=>({id,chapter:id,title:id}));
const exercises=units.map(u=>({id:u.id+"1",topicId:u.id}));
const a={topicId:"a",exerciseId:"a1",title:"exercise",answer:"private answer",score:95};
const plan=attempts=>studyPlan({units,exercises,attempts});
test("drafts and empty answers do not generate recommendations",()=>{
 assert.equal(plan([]),null);
 assert.equal(plan([{...a,status:"draft"},{...a,answer:" "}]),null);
});
test("recommend available exercises, prioritizing review and keeping answers private",()=>{
 assert.equal(plan([a]).options[0].unit.id,"b");
 assert.equal(plan([{...a,selfRating:"revisit"}]).options[0].unit.id,"a");
 assert.equal(plan([{...a,score:30}]).options[0].unit.id,"a");
 assert.ok(!JSON.stringify(plan([a]).context).includes(a.answer));
});
test("only accept model choices from the list",()=>{
 assert.equal(parseChoice("2|练习",2).index,1);
 for(const text of ["3|练习","0|练习","1| ","其他"])assert.throws(()=>parseChoice(text,2));
});
