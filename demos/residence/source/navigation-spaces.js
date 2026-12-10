import {X,Z} from './plan-data.js';

// 導覽視點沿用校準圖面座標；定位陽台是切換觀景位置，不把窗戶改成通行門。
const point=(x,y,p)=>Object.freeze([X(x),y,Z(p)]);
const space=(label,subtitle,group,position,target,marker,fov=66,kind='room')=>Object.freeze({
  label,subtitle,group,kind,position:point(...position),target:point(...target),
  marker:point(marker[0],1.4,marker[1]),fov,
});
const map=(label,subtitle,position,target,fov)=>Object.freeze({
  label,subtitle,group:'總覽',kind:'map',position:Object.freeze(position),target:Object.freeze(target),
  marker:Object.freeze([6.6,1.4,-5.2]),fov,
});

export const SPACE_VIEWS=Object.freeze({
  living:space('客廳','會客座席、電視牆與窗景','公共空間',[580,1.58,1210],[1050,1.0,1585],[750,1580]),
  dining:space('餐廳','餐桌、中島與白玻璃冰箱','公共空間',[565,1.6,1100],[1070,1.1,735],[765,1010]),
  kitchen:space('廚房','獨立廚房與沿牆工作檯','公共空間',[1301,1.6,925],[1405,1.2,520],[1315,635],70),
  entry:space('玄關','入口、鞋櫃與衣物收納','公共空間',[620,1.58,555],[540,1.1,330],[563,560]),
  storage:space('儲藏室','層架與轉折收納空間','公共空間',[900,1.58,430],[850,1.2,320],[865,415]),
  game:space('輕起居室／遊戲室','閱讀、按摩椅與貓咪活動區','公共空間',[1450,1.58,1280],[1250,1.0,1750],[1370,1510]),
  hall:space('走道','連接各房間的室內動線','公共空間',[1810,1.58,1050],[1300,1.2,1050],[1730,1045],70),
  child:space('小孩房','床鋪、書桌與衣物收納','私領域',[1930,1.58,800],[2200,1.0,590],[2145,710]),
  study:space('書房','書櫃、座椅與窗邊空間','私領域',[2155,1.58,1040],[2320,1.05,1190],[2240,1100]),
  dressing:space('更衣室','衣櫃與梳妝區','私領域',[1740,1.58,1450],[1835,1.15,1300],[1795,1400]),
  master:space('主臥','床鋪、床頭與陽台窗景','私領域',[2030,1.58,1790],[2260,1.0,1600],[2210,1610]),
  'guest-bath-a':space('客浴（小孩房側）','面盆、浴缸與衛浴設備','衛浴',[1740,1.58,620],[1550,.9,510],[1660,620],70),
  'guest-bath-b':space('客浴（走道側）','面盆、淋浴與浴缸','衛浴',[1650,1.58,870],[1740,1.0,770],[1660,885],70),
  'master-bath':space('主浴','雙面盆、淋浴與浴缸區','衛浴',[1760,1.58,1750],[1880,1.05,1660],[1760,1745],70),
  'balcony-living':space('客廳陽台','沿陽台長向欣賞地坪、欄杆與外景','陽台',[760,1.58,1990],[1000,1.2,2070],[755,1980],66,'balcony'),
  'balcony-game':space('輕起居室陽台','沿欄杆望向陽台外景','陽台',[1450,1.58,1990],[1620,1.2,2070],[1458,1980],66,'balcony'),
  'balcony-master':space('主臥陽台','沿陽台長向望向室外','陽台',[2140,1.58,1980],[2300,1.2,2070],[2128,1970],66,'balcony'),
  'balcony-study':space('書房外側陽台','沿外側步道與欄杆欣賞外景','陽台',[2555,1.58,1170],[2640,1.2,1340],[2555,1160],66,'balcony'),
  'rear-balcony':space('後陽台','廚房後門與外側空間','陽台',[1750,1.58,330],[1510,1.35,365],[1700,327],66,'balcony'),
  overview:map('全屋俯瞰','俯瞰格局並選取各空間',[17,19,10],[6.6,0,-5.2],47),
  plan:map('平面核對','對照原圖與空間位置',[6.6,25,-5.0],[6.6,0,-5.0],45),
});

export const SPACE_IDS=Object.freeze(Object.keys(SPACE_VIEWS).filter(id=>SPACE_VIEWS[id].kind!=='map'));
