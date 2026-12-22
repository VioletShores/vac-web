// Run the shipped auth.html scripts offline with synthetic verification results.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'auth.html'), 'utf8');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
const barScript = scripts.find(s => s.includes('vacBackBar'));
const footerScript = scripts.find(s => s.includes('returnDemoBtn'));
const ceremony = scripts.find(s => s.includes('function showSuccess()'));
const success = ceremony.match(/function showSuccess\(\)\s*\{[\s\S]*?\n\}/)[0];
const origin = 'https://vacprotocol.org';
const ownerQuery = '?return=%2Fgrant%3Freview%3D4049';

function render(search, {verified=true, embedded=false, vault=false, referrer='', nav=barScript}={}) {
    const nodes = new Map();
    const node = () => ({style:{}, textContent:'', innerHTML:'', appendChild(child) {
        if (child.id) nodes.set(child.id, child);
    }});
    const body = node();
    const document = {
        referrer, body, createElement:node,
        getElementById:id=>nodes.get(id)||null,
        querySelector:selector=>nodes.get(selector.slice(1))||null
    };
    for (const id of ['vacBackBar','returnDemoBtn','enterAppBtn','navStatus','successName','successOrg',
        'successScore','successEyebrow','successTitle','successModalities','chainDisplay','shareUrl','claimPills']) {
        nodes.set(id,{...node(),id,parentNode:body});
    }
    const bar = node(), footer = nodes.get('returnDemoBtn');
    nodes.get('vacBackBar').querySelector = () => bar;
    footer.style.display = 'none';
    const location = new URL('/auth' + search, origin);
    const window = {location,history:{replaceState(){}},postMessage(){}};
    window.parent = embedded ? {postMessage(){}} : window;
    let handedOff = 0;
    if (vault) window.VACVaultHandoff = {onVerified(){handedOff++}};
    const context = vm.createContext({
        window, location, document, URL, URLSearchParams,
        localStorage:{setItem(){},getItem(){return null}}, setInterval(){},clearInterval(){},
        userData:()=>({name:'Test',email:'owner@example.invalid'}),
        authResult:{authenticated:verified,session:{auth_level:'full',token:'synthetic'},
            biometric_verification:{overall_score:0.94,trust_level:'high'}},
        startVouchPolling(){}, goToStep(step){assert.equal(step,4)}
    });
    for (const source of [nav,footerScript,success+'\nshowSuccess();']) {
        vm.runInContext(source,context);
    }
    return {bar,footer,primary:nodes.get('vacContinueBtn'),decision:nodes.get('vacDecisionContinue'),handedOff};
}

test('the verified owner returns to the exact merge review without a demo or extra query fields',()=>{
    for(const search of [ownerQuery,ownerQuery+'&verified=true&email=owner%40example.invalid']) {
        const {bar,primary,footer} = render(search);
        assert.equal(primary.href,'/grant?review=4049');
        assert.equal(primary.textContent,'Continue to merge review #2323 →');
        assert.equal(bar.href,primary.href);
        assert.equal(bar.textContent,'← Back to merge review #2323');
        assert.ok(footer.hidden || footer.style.display==='none');
    }
});

test('verified query-work return uses only the published task and never the ordinary grant or a demo',()=>{
    const nav=barScript.replace(/var queryReview = [^;]+;/,'var queryReview = {task:4567,pr:3456};');
    const search='?return=%2Fgrant%3Freview%3D4567';
    const {bar,primary}=render(search,{nav});
    assert.equal(primary.href,'/grant?review=4567');
    assert.equal(primary.textContent,'Continue to merge review #3456 →');
    assert.equal(bar.href,primary.href);
    assert.equal(bar.textContent,'← Back to merge review #3456');
    assert.equal(render(search,{nav,vault:true}).primary,undefined);
    assert.equal(render(search,{nav,verified:false}).primary,undefined);
    assert.equal(render(search,{nav,embedded:true}).primary,undefined);
    assert.notEqual(render(search+'%26review%3D4049',{nav}).primary.href,primary.href);
});

test('ordinary grant stays separate from the one owner decision',()=>{
    const {primary} = render('?return=%2Fgrant');
    assert.equal(primary.href,'/grant');
    assert.equal(primary.textContent,'Continue to merge review →');
});

test('the four demo destinations and fallback still return to #matters',()=>{
    for(const demo of ['tribunal-demo','financial-demo','trusted-water-demo','clinical-demo']) {
        const {primary} = render('?return=%2F'+demo);
        assert.equal(primary.href,origin+'/'+demo+'#matters');
        assert.equal(primary.textContent,demo==='tribunal-demo'?'Continue to the matters →':'Continue to the scenario →');
    }
    assert.equal(render('',{referrer:origin+'/financial-demo.html'}).primary.href,
        origin+'/financial-demo.html#matters');
    assert.equal(render('').primary.href,origin+'/tribunal-demo#matters');
    assert.equal(render('?return=https%3A%2F%2Fother.invalid%2Fgrant%3Freview%3D4049').primary.href,
        origin+'/tribunal-demo#matters');
});

test('neither a partial result nor a parent frame gets the verified onward action',()=>{
    assert.equal(render(ownerQuery,{verified:false}).primary,undefined);
    assert.equal(render(ownerQuery,{embedded:true}).primary,undefined);
});

test('Vault handoff keeps precedence and ignores the return parameter',()=>{
    const {bar,primary,decision,handedOff}=render(ownerQuery,{vault:true});
    assert.equal(handedOff,1);
    assert.equal(primary,undefined);
    assert.equal(decision,undefined);
    assert.equal(bar.href,undefined);
});

test('a decision receipt keeps its own continuation without a duplicate primary action',()=>{
    const url='https://api.athenapilot.ai/d/abcd';
    const {primary,decision}=render('?return='+encodeURIComponent(url));
    assert.equal(primary,undefined);
    assert.equal(decision.href,url+'#vac_token=synthetic');
    assert.equal(decision.textContent,'Continue to confirm your decision →');
});
