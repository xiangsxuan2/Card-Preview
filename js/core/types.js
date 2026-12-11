/**
 * 《五张牌》M0 核心契约（唯一事实源）
 *
 * 约束：
 * - 本文件只放类型与静态数据，不 import 任何引擎 / UI / 平台代码。
 * - 所有源文件必须是“可擦除语法”的 TypeScript：禁止 enum / namespace /
 *   参数属性 / TS 装饰器。Node 与浏览器构建均依赖此约束。
 */

                                         

/** rank: 2..14，A = 14（但 A 可组成 A-2-3-4-5） */
                                                            

                      
          
          
             
           
              
           
               
          
                    

                        
                
                    
                   
                        
                       
  

/** 牌型基础表（docs/modules/03-牌与牌型.md，顺序即优先级，从高到低） */
export const HAND_TABLE                             = {
  straightFlush: { label: '同花顺', baseChips: 100, baseMult: 8, chipsPerLevel: 40, multPerLevel: 4 },
  four: { label: '四条', baseChips: 60, baseMult: 7, chipsPerLevel: 30, multPerLevel: 3 },
  fullHouse: { label: '葫芦', baseChips: 40, baseMult: 4, chipsPerLevel: 25, multPerLevel: 2 },
  flush: { label: '同花', baseChips: 35, baseMult: 4, chipsPerLevel: 15, multPerLevel: 2 },
  straight: { label: '顺子', baseChips: 30, baseMult: 4, chipsPerLevel: 30, multPerLevel: 3 },
  three: { label: '三条', baseChips: 30, baseMult: 3, chipsPerLevel: 20, multPerLevel: 2 },
  twoPair: { label: '两对', baseChips: 20, baseMult: 2, chipsPerLevel: 20, multPerLevel: 1 },
  pair: { label: '对子', baseChips: 10, baseMult: 2, chipsPerLevel: 15, multPerLevel: 1 },
  high: { label: '高牌', baseChips: 5, baseMult: 1, chipsPerLevel: 10, multPerLevel: 1 },
};

/** 手牌判定结果 */
                        
                 
                
                        
                  
                    
                   
                
  

                                                            
                                                                                    

/**
 * 每计数方式：
 * none 1 | jokerCount 小丑数量 | scoringCard 计分牌数 | scoringSuit 指定花色计分牌数
 * faceCard 人头牌计分牌数 | counter 该小丑成长计数 | discardedCard 本次弃牌数 |
 * handsLeft 剩余出牌数
 */
                      
          
                
                 
                 
              
             
                   
               
                   
              
                                  
              
                   
                  
                           
            

                              
                                                 
                        
                     
                     
               
                     
                        
                       
                     
                    
  

                           
                        
              
                
                 
                              
              
                             
  

                                    

                        
             
               
                           
                      
               
                     
               
                         
                        
              
                      
                
  

/** 一局中的小丑实例；counter 用于成长型 */
                             
                
                  
  

/** 计分归因的单个步骤 */
                         
                                                    
                 
                
                 
                
                 
                     
                    
                  
  

                           
                
               
                
                     
  

/** 计分纯函数的输入 */
                          
                 
                  
               
               
                 
                    
                          
                
                                              
                        
                                
                         
                                
                    
  

/** 结算页 / 统计用 */
                                                                        

// ---------------------------------------------------------------------------
// M1：4 Ante / 12 关 / 商店 / Boss / 存档
// ---------------------------------------------------------------------------

                                                 

/** 一局的生命周期：盲注中 / 商店中 / 已结算 */
                                                   
                                       

/** 牌型等级：每型 1..10 */
                                                  

                        
                            
                
                   
                        
                       
                      
  

                     
                    
                    
                 
                       
                    
                       

/** Boss 数据（docs/modules/06-盲注与Boss.md） */
                       
             
               
                  
               
                  
                         
                     
              
                
  

                       
                                                              
                                                                                  

                         
                      
                
                     
                     
                      
  

                               
                             
               
                              
                     
               
                     
           
                   
                
  

                        
                  
                    
                                
                   
               
               
                                    
  

                                                        

                       
               
                                                     
                     
                                        
                     
                                        
                       
                                      
                         
                                              
                   
                                               
                        
               
                   
                
                     
                      
                         
                        
                        
                  
                           
                         
                  
                                     
  

                        
            
                 
                      
  


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/types.ts