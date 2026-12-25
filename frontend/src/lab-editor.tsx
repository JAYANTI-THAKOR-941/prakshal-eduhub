import { useEffect,useRef } from 'react'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js'
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker'

Object.assign(globalThis,{MonacoEnvironment:{getWorker:()=>new EditorWorker()}})

export function LabEditor({language,value,onChange}:{language:string;value:string;onChange:(value:string)=>void}){
  const container=useRef<HTMLDivElement>(null)
  const instance=useRef<monaco.editor.IStandaloneCodeEditor|null>(null)
  const change=useRef(onChange)
  change.current=onChange
  useEffect(()=>{
    if(!container.current)return
    const editor=monaco.editor.create(container.current,{
      value,language,theme:'vs-dark',ariaLabel:'Lab source editor',automaticLayout:true,
      minimap:{enabled:false},fontSize:13,wordWrap:'on',scrollBeyondLastLine:false,fontFamily:'"JetBrains Mono Variable", monospace',
    })
    instance.current=editor
    const listener=editor.onDidChangeModelContent(()=>change.current(editor.getValue()))
    return()=>{
      listener.dispose()
      editor.getModel()?.dispose()
      editor.dispose()
      instance.current=null
    }
  },[language])
  useEffect(()=>{
    const editor=instance.current
    if(editor&&editor.getValue()!==value)editor.setValue(value)
  },[value])
  return <div ref={container} style={{height:285}}/>
}

