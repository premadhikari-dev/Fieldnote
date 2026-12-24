// Run only on the ORIGINAL planner page in the browser that holds your plans.
// This reads two keys and downloads a local backup. Nothing is uploaded or changed.
(()=>{
  const read=key=>JSON.parse(localStorage.getItem(key)||'null')
  const data={workspace:read('gmb-content-planner-v2'),legacy:read('gmb-winter-planner-2026-27-v1')}
  if(!data.workspace&&!data.legacy){alert('No saved plans found in this browser.');return}
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
  link.download='Original planner backup.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
})()
