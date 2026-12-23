import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const url=process.env.EDUHUB_BROWSER_URL||'http://localhost:5173'
const channel=process.env.EDUHUB_BROWSER_CHANNEL
const browser=await chromium.launch({headless:true,...(channel?{channel}:{})})
const page=await browser.newPage({viewport:{width:1440,height:980}})
const errors=[]
page.on('pageerror',error=>errors.push(error.message))
page.on('response',res=>{if(res.status()>=500)errors.push(res.status()+' '+res.url())})
const open=path=>page.goto(url+path,{waitUntil:'domcontentloaded',timeout:20000})
const heading=title=>page.getByRole('heading',{name:title,exact:true}).waitFor({timeout:15000})
try{
  await open('/')
  await heading('Welcome back, Priya!')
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
  const sizing=await page.evaluate(()=>({viewport:innerWidth,body:document.documentElement.scrollWidth}))
  assert.equal(sizing.viewport,sizing.body,'The mobile dashboard should fit the viewport')
  assert.deepEqual(errors,[])
  console.log('Passed student creation, search, role switching, bookmarking, Monaco preview, DHCP, achievements, calendar and mobile navigation.')
}catch(error){
  console.error((await page.locator('body').innerText().catch(()=>'' )).slice(0,1500))
  console.error(errors.join('\n'))
  throw error
}finally{
  await browser.close()
}

