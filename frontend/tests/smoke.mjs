import assert from 'node:assert/strict'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url=process.env.EDUHUB_BROWSER_URL||'http://localhost:5173'
const channel=process.env.EDUHUB_BROWSER_CHANNEL
const browser=await chromium.launch({headless:true,...(channel?{channel}:{})})
const page=await browser.newPage({viewport:{width:1440,height:980},reducedMotion:'reduce'})
const errors=[]
page.on('pageerror',error=>errors.push(error.message))
page.on('response',res=>{if(res.status()>=500)errors.push(res.status()+' '+res.url())})
const open=path=>page.goto(url+path,{waitUntil:'domcontentloaded',timeout:20000})
const heading=title=>page.getByRole('heading',{name:title,exact:true}).waitFor({timeout:15000})
const fit=async label=>{
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  const sizing=await page.evaluate(()=>({viewport:innerWidth,body:document.documentElement.scrollWidth}))
  assert.equal(sizing.viewport,sizing.body,label+' should fit the viewport')
}
try{
  await open('/')
  await heading('Welcome back, Priya!')
  const brand=page.getByRole('link',{name:'Prakshal IT Academy dashboard',exact:true})
  await brand.getByRole('img',{name:'Prakshal IT Academy'}).waitFor()
  assert.equal((await brand.textContent()).trim(),'')
  const navigation=page.getByRole('navigation',{name:'Main navigation'})
  const academics=navigation.getByRole('button',{name:'Academics',exact:true})
  await academics.click()
  assert.equal(await academics.getAttribute('aria-expanded'),'false')
  await navigation.getByRole('link',{name:'Courses',exact:true}).waitFor({state:'hidden'})
  await academics.click()
  await navigation.getByRole('link',{name:'Courses',exact:true}).waitFor()
  await page.getByRole('link',{name:'Add student',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('Full name').fill('Browser Test Student')
  await dialog.getByLabel('Email address').fill('browser.'+Date.now()+'@example.test')
  await dialog.getByLabel('Temporary password').fill('Browser-verified-passphrase '+Date.now())
  await dialog.getByRole('button',{name:'Create student'}).click()
  await dialog.getByRole('heading',{name:'Browser Test Student'}).waitFor({timeout:12000})
  await dialog.getByRole('button',{name:'Close dialog'}).click()
  await page.getByRole('button',{name:'Global search'}).click()
  await page.getByLabel('Search workspace').fill('MERN')
  await page.getByRole('button',{name:/MERN Stack Development/}).first().waitFor({timeout:10000})
  await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'Account menu'}).click()
  await page.getByLabel('Preview another role').selectOption('student')
  await heading('Learning dashboard')
  await open('/knowledge')
  await heading('Build a semantic web page')
  const bookmark=page.getByRole('button',{name:/^(Remove bookmark|Bookmark)$/i})
  await bookmark.waitFor()
  const previous=(await bookmark.innerText()).trim()
  await bookmark.click()
  const next=previous==='Remove bookmark'?'Bookmark':'Remove bookmark'
  await page.getByRole('button',{name:next,exact:true}).waitFor({timeout:8000})
  await page.getByRole('button',{name:next,exact:true}).click()
  await open('/labs')
  await page.locator('.monaco-editor').waitFor({timeout:20000})
  await page.getByRole('button',{name:'Run preview'}).click()
  const preview=page.frameLocator('iframe[title="Sandboxed programming preview"]')
  await preview.getByRole('button',{name:'Mark today complete'}).click()
  await preview.getByText('Practice recorded!').waitFor({timeout:10000})
  await page.getByRole('button',{name:'Networking',exact:true}).click()
  await page.getByRole('button',{name:'Simulate address leases'}).click()
  await page.getByText('192.168.10.100/24',{exact:true}).waitFor({timeout:5000})
  await open('/achievements')
  await heading('Learning badges')
  await open('/calendar')
  await heading('Calendar')
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('button',{name:'Open navigation'}).click()
  await page.getByRole('navigation',{name:'Main navigation'}).getByText('Dashboard',{exact:true}).click()
  await heading('Learning dashboard')
  await fit('The mobile dashboard')
  await page.getByRole('navigation',{name:'Mobile shortcuts'}).getByRole('link',{name:'Assignments'}).click()
  await heading('Assignments')
  await page.getByRole('heading',{name:/^To do/}).waitFor()
  await fit('Assignment board')

  const dashboards=[
    ['superAdmin','Dashboard'],['branchAdmin','Dashboard'],['faculty','Faculty dashboard'],
    ['student','Learning dashboard'],['accountant','Finance dashboard'],['counsellor','Admissions dashboard'],
  ]
  for(const [role,title] of dashboards){
    const auth=await page.request.post(url+'/api/auth/demo',{headers:{'X-EduHub-Request':'1'},data:{role}})
    assert.equal(auth.status(),200)
    await page.setViewportSize({width:1440,height:1000})
    await open('/')
    await heading(title)
    await page.locator('.dashboard-bento').waitFor()
    for(const width of [1440,1024,900,390,320]){
      await page.setViewportSize({width,height:950})
      await fit(role+' dashboard at '+width)
      if(process.env.EDUHUB_SCREENSHOTS&&['branchAdmin','faculty','student'].includes(role)){
        await page.screenshot({path:join(process.env.EDUHUB_SCREENSHOTS,role+'-'+width+'.png'),animations:'disabled'})
      }
    }
  }
  const auth=await page.request.post(url+'/api/auth/demo',{headers:{'X-EduHub-Request':'1'},data:{role:'branchAdmin'}})
  assert.equal(auth.status(),200)
  for(const [path,title] of [
    ['/students','Students'],['/faculty','Faculty'],['/courses','Courses'],['/batches','Batches'],['/attendance','Attendance'],
    ['/lectures','Lecture logs'],['/timetable','Timetable'],['/knowledge','Knowledge Hub'],['/assignments','Assignments'],
    ['/exams','Examinations'],['/internships','Internships'],['/fees','Fees & payments'],['/certificates','Certificates'],
    ['/announcements','Announcements'],['/reports','Reports & analytics'],['/calendar','Calendar'],['/competitions','Competitions'],
    ['/discussions','Discussions'],['/career','Career Hub'],['/settings','Settings'],
  ]){
    await open(path)
    await heading(title)
    await page.locator('.skeleton-stack').first().waitFor({state:'hidden',timeout:12000})
    await fit(path+' on mobile')
  }
  await open('/students')
  await page.getByRole('button',{name:'Grid view'}).click()
  await page.locator('.profile-card').first().waitFor()
  await page.getByRole('button',{name:'View profile'}).first().click()
  await page.getByRole('dialog').locator('.profile-title').waitFor()
  await page.getByRole('button',{name:'Close dialog'}).click()
  await page.getByRole('button',{name:'Import',exact:true}).click()
  await page.getByLabel('Account spreadsheet').setInputFiles({
    name:'students.csv',mimeType:'text/csv',buffer:Buffer.from('name,email\nPreview Student,preview-'+Date.now()+'@example.test\n'),
  })
  await page.getByRole('button',{name:'Preview import'}).click()
  await page.getByRole('button',{name:'Import 1 account'}).waitFor()
  await page.getByRole('button',{name:'Close dialog'}).click()
  await open('/attendance')
  const batch=page.getByRole('combobox',{name:'Batch',exact:true})
  await batch.locator('option').nth(1).waitFor({state:'attached'})
  await batch.selectOption({index:1})
  await page.getByRole('region',{name:'Batch attendance register'}).getByRole('table').waitFor()
  await fit('Attendance register on mobile')
  await open('/calendar')
  await page.locator('.calendar-grid .calendar-cell').first().waitFor()
  const calendarFits=await page.locator('.calendar-scroll').evaluate(element=>element.scrollWidth<=element.clientWidth)
  assert.ok(calendarFits,'The mobile calendar should show all seven days on screen')
  await open('/courses')
  await page.locator('.catalog-row').first().waitFor()
  assert.equal(await page.locator('main img').count(),0,'The catalog should contain no images')
  await page.locator('.catalog-open').first().click()
  const courseDialog=page.getByRole('dialog')
  await courseDialog.locator('.course-facts').waitFor()
  assert.equal(await courseDialog.locator('img').count(),0,'Course details should contain no images')
  await page.getByRole('button',{name:'Close dialog'}).click()
  await fit('Course catalog on mobile')
  assert.deepEqual(errors,[])
  console.log('Passed core workflows, grouped sidebar navigation, image-free course catalog and details, six role dashboards at five widths, and twenty mobile routes.')
}catch(error){
  console.error((await page.locator('body').innerText().catch(()=>'' )).slice(0,1500))
  console.error(errors.join('\n'))
  throw error
}finally{
  await browser.close()
}

