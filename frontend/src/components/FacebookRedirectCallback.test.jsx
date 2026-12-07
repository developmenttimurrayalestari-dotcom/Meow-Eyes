import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route,useLocation} from 'react-router-dom';
import FacebookRedirectCallback from './FacebookRedirectCallback';
import {setToken} from '../lib/api';
import {rememberAuthReturn} from '../lib/authReturn';
const mockRefresh=jest.fn();
jest.mock('../contexts/AuthContext',()=>({useAuth:()=>({refreshMe:mockRefresh})}));
jest.mock('../lib/api',()=>({setToken:jest.fn()}));
let host,root;
beforeEach(()=>{jest.clearAllMocks();sessionStorage.clear();host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
function Target(){const location=useLocation();return <p>{location.pathname+location.search}</p>;}
async function mount(result){await act(async()=>root.render(<MemoryRouter initialEntries={['/auth/facebook/callback?result='+result]}><Routes>
  <Route path="/auth/facebook/callback" element={<FacebookRedirectCallback/>}/>
  {['/setup-password','/setup-pin','/checkout'].map(path=><Route key={path} path={path} element={<Target/>}/>)}</Routes></MemoryRouter>));}

test.each([
  [{provider:'facebook',has_password:false,has_pin:false},'/setup-password?return_to=%2Fcheckout'],
  [{provider:'facebook',has_password:true,has_pin:false},'/setup-pin?return_to=%2Fcheckout'],
  [{provider:'facebook',has_password:true,has_pin:true},'/checkout']
])('cookie login follows security setup and checkout destination %#',async(user,target)=>{
  mockRefresh.mockResolvedValue(user);rememberAuthReturn('/checkout');sessionStorage.setItem('meow_referral','REFERRAL');
  await mount('success');expect(host.textContent).toBe(target);
  expect(setToken).toHaveBeenCalledWith(null);expect(sessionStorage.getItem('meow_referral')).toBeNull();
});

test.each(['cancelled','expired','existing_account','email_required','inactive','unavailable','failed','unexpected'])('callback error %s does not sign in',async result=>{
  await mount(result);expect(host.querySelector('[role=alert]')).not.toBeNull();
  expect(mockRefresh).not.toHaveBeenCalled();expect(setToken).not.toHaveBeenCalled();
});

test('missing session cookie is explained instead of accepting query parameters as identity',async()=>{
  mockRefresh.mockResolvedValue(undefined);await mount('success');
  expect(host.querySelector('[role=alert]').textContent).toContain('cookie');
});
