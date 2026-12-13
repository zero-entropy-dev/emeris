// Parse supplied text only. Never resolve from the host filesystem or execute project code.
export function analyse(ts, sources) {
  const graph = new Map();
  for (const [path,text] of Object.entries(sources)) {
    graph.set(path,{path,text,imports:new Set(),users:new Set(),unresolved:new Set(),functions:[],warnings:[]});
  }
  for (const file of graph.values()) {
    const tree=ts.createSourceFile(file.path,file.text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
    const line=node=>tree.getLineAndCharacterOfPosition(node.getStart(tree)).line+1;
    for (const diagnostic of tree.parseDiagnostics) {
      file.warnings.push(ts.flattenDiagnosticMessageText(diagnostic.messageText,' '));
    }
    function dependency(spec) {
      if (!spec.startsWith('./') && !spec.startsWith('../')) {file.unresolved.add(spec);return;}
      const parts=file.path.split('/').slice(0,-1);
      for (const part of spec.split('/')) {
        if (part==='..') {if(!parts.length){file.unresolved.add(spec);return;} parts.pop();}
        else if (part && part!=='.') parts.push(part);
      }
      const base=parts.join('/');
      const target=[base,base.replace(/\.js$/,'.ts'),base+'.ts',base+'/index.ts'].find(p=>graph.has(p));
      if(!target){file.unresolved.add(spec);return;}
      file.imports.add(target);graph.get(target).users.add(file.path);
    }
    function visit(node) {
      if ((ts.isImportDeclaration(node)||ts.isExportDeclaration(node)) && node.moduleSpecifier &&
          ts.isStringLiteralLike(node.moduleSpecifier)) dependency(node.moduleSpecifier.text);
      if (ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword) {
        const spec=node.arguments[0];
        if(spec&&ts.isStringLiteralLike(spec))dependency(spec.text);
        else file.unresolved.add('Dynamic import at line '+line(node));
      }
      if(ts.isImportTypeNode(node)&&ts.isLiteralTypeNode(node.argument)&&ts.isStringLiteral(node.argument.literal))
        dependency(node.argument.literal.text);
      if(ts.isImportEqualsDeclaration(node)&&ts.isExternalModuleReference(node.moduleReference)&&
         ts.isStringLiteral(node.moduleReference.expression))dependency(node.moduleReference.expression.text);
      if (node.name && (((ts.isFunctionDeclaration(node)||ts.isMethodDeclaration(node))&&node.body) ||
          ((ts.isVariableDeclaration(node)||ts.isPropertyDeclaration(node))&&node.initializer&&
          (ts.isArrowFunction(node.initializer)||ts.isFunctionExpression(node.initializer))))) {
        file.functions.push({name:node.name.getText(tree),line:line(node.name)});
      }
      ts.forEachChild(node,visit);
    }
    visit(tree);
  }
  return graph;
}

export function compare(before,after) {
  return [...new Set([...before.keys(),...after.keys()])].sort().map(path=>{
    const a=before.get(path), b=after.get(path);
    const status=!a?'Added':!b?'Removed':a.text!==b.text?'Edited':'';
    const links=[];
    for(const target of b?.imports??[])if(!a?.imports.has(target))links.push({target,added:true});
    for(const target of a?.imports??[])if(!b?.imports.has(target))links.push({target,added:false});
    return {path,status,links};
  });
}
